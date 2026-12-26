import { execFile } from "node:child_process";
import { sign, type KeyObject } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { simpleGit } from "simple-git";
import type { z } from "zod";
import { checkProposalPath } from "@universe/contrib";
import { pluginManifestSchema } from "@universe/plugin-sdk";
import type { files } from "@universe/shared";
import { parseVersion, type Proposal } from "@universe/shared";
import { checks } from "./ci.js";
import { Problem } from "./governance.js";

const execute = promisify(execFile);
type Input = z.infer<typeof files>["files"];
const branch = (p: Pick<Proposal, "id" | "target">) =>
  "proposal/" + p.id + "-" + (p.target ?? "architecture");
const bad = (message: string) => new Problem(422, message);
const folder = (p: Pick<Proposal, "target" | "category">) =>
  (p.category === "gamemode" ? "gamemodes/" : "plugins/") + p.target;
export function validatePaths(p: Pick<Proposal, "target" | "category">, changes: Input) {
  const paths = new Set<string>();
  for (const { path } of changes) {
    const permission = checkProposalPath(p.category, path, p.target ? { target: p.target } : {});
    if (!permission.allowed) throw bad(permission.reason);
    if (
      paths.has(path.toLowerCase()) ||
      path
        .split("/")
        .some(
          (part) =>
            !/^[@a-zA-Z0-9_-][@a-zA-Z0-9_.-]*$/.test(part) ||
            part.endsWith(".") ||
            /^(node_modules|dist|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
        )
    )
      throw bad("Ruta no válida: " + path);
    paths.add(path.toLowerCase());
    if (p.category === "content") {
      if (path.startsWith("worlds/") && !/^worlds\/[a-z][a-z0-9-]+\.world\.json$/.test(path))
        throw bad("Se necesita un documento .world.json.");
    } else if (
      p.category !== "architecture" &&
      !/^(plugin\.json|src\/.+\.ts|assets\/.+)$/.test(path.slice(folder(p).length + 1))
    ) {
      throw bad(
        "Solo se admiten plugin.json, fuentes TypeScript y assets. La plataforma genera la configuración.",
      );
    }
  }
}

async function scaffold(dir: string, p: Proposal) {
  const base = folder(p),
    prefix = p.category === "gamemode" ? "gamemode" : "plugin";
  const template = join(dir, "plugins/jump-pads");
  const pkg = JSON.parse(await readFile(join(template, "package.json"), "utf8"));
  pkg.name = "@universe/" + prefix + "-" + p.target;
  pkg.description = p.title;
  await mkdir(join(dir, base), { recursive: true });
  await writeFile(join(dir, base, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  await writeFile(join(dir, base, "tsconfig.json"), await readFile(join(template, "tsconfig.json")));
  const lock = join(dir, "pnpm-lock.yaml"),
    source = await readFile(lock, "utf8");
  const block = /^ {2}plugins\/jump-pads:\n(?: {4}.*\n)+/m.exec(source)?.[0];
  if (!block) throw bad("Falta la plantilla del lockfile.");
  await writeFile(
    lock,
    source.replace("\n  worlds:", "\n" + block.replace("plugins/jump-pads", base) + "\n  worlds:"),
  );
}

async function manifest(dir: string, p: Proposal) {
  if (p.category === "architecture" || p.category === "content") return [];
  const content = await readFile(join(dir, folder(p), "plugin.json"), "utf8").catch(() => "");
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    throw bad("Incluye un plugin.json válido en el primer envío.");
  }
  const m = pluginManifestSchema.parse(raw);
  if (
    m.id !== p.target ||
    m.entry !== "dist/index.js" ||
    (m.kind === "gamemode") !== (p.category === "gamemode") ||
    (m.kind !== "gamemode" && m.permissions.includes("world.write:any"))
  )
    throw bad("Revisa el id, tipo, entrada y permisos del manifiesto.");
  return m.permissions;
}

export class Repository {
  readonly root: string;
  constructor(
    root: string,
    readonly artifacts: string,
    private key: KeyObject,
    private run = checks,
  ) {
    this.root = resolve(root);
  }
  async inspect(path?: string) {
    const git = simpleGit(this.root);
    const files = (await git.raw(["ls-tree", "-r", "--name-only", "main"]))
      .trim()
      .split("\n")
      .filter((f) =>
        /^(AGENTS\.md|README\.md|(?:apps|docs|packages|plugins|gamemodes|worlds)\/[a-zA-Z0-9_./-]+\.(?:md|ts|tsx|json|css))$/.test(
          f,
        ),
      );
    if (path === undefined) return { files };
    if (!files.includes(path)) throw new Problem(404, "Archivo desconocido.");
    return { path, content: await git.raw(["show", "main:" + path]) };
  }
  async diff(revision: string) {
    if (!/^[a-f0-9]{40}$/.test(revision)) throw bad("Revisión incorrecta.");
    return simpleGit(this.root).raw(["diff", "--no-ext-diff", "--no-textconv", "main..." + revision, "--"]);
  }
  async create(p: Pick<Proposal, "id" | "target">) {
    const git = simpleGit(this.root);
    if ((await git.raw(["rev-parse", "--is-bare-repository"])).trim() !== "true")
      throw bad("Se necesita un repositorio bare independiente.");
    await git.raw(["branch", branch(p), "main"]);
  }
  async ensureBranch(p: Proposal) {
    if (!(await simpleGit(this.root).raw(["branch", "--list", branch(p)])).trim()) await this.create(p);
  }

  private async checkout<T>(p: Proposal, fn: (dir: string, git: ReturnType<typeof simpleGit>) => Promise<T>) {
    const dir = await mkdtemp(join(tmpdir(), "universe-"));
    try {
      await execute("git", ["clone", "--no-local", "-b", branch(p), this.root, dir], { windowsHide: true });
      const git = simpleGit(dir);
      await git.addConfig("user.name", "Universe");
      await git.addConfig("user.email", "platform@universe.invalid");
      if (/^(120000|160000) /m.test(await git.raw(["ls-tree", "-r", "HEAD"])))
        throw bad("No se permiten enlaces ni submódulos.");
      if (p.revision && (await git.revparse(["HEAD"])).trim() !== p.revision)
        throw bad("La rama ya no coincide con la propuesta.");
      return await fn(dir, git);
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  async commit(p: Proposal, changes: Input) {
    validatePaths(p, changes);
    return this.checkout(p, async (dir, git) => {
      if (!p.revision && p.category !== "architecture" && p.category !== "content") {
        if ((await git.raw(["ls-tree", "HEAD", folder(p)])).trim()) throw bad("Ese plugin ya existe.");
        await scaffold(dir, p);
      }
      for (const { path, content } of changes) {
        const full = join(dir, path);
        await mkdir(dirname(full), { recursive: true });
        await writeFile(full, content);
      }
      const permissions = await manifest(dir, p);
      await git.add(["-A"]);
      if (!(await git.diff(["--cached", "--name-only"])).trim()) throw bad("No hay cambios.");
      await git.commit("Propuesta " + p.id + " de " + p.author);
      const revision = (await git.revparse(["HEAD"])).trim();
      const paths = (await git.diff(["--name-only", "origin/main...HEAD"])).trim().split("\n");
      await git.raw(["push", "origin", "HEAD:refs/heads/" + branch(p)]);
      return { revision, paths, permissions };
    });
  }

  async check(p: Proposal, merge: boolean) {
    return this.checkout(p, async (dir, git) => {
      let release: string | null = null;
      if (merge) {
        await git.rebase(["origin/main"]);
        const source = join(dir, "packages/shared/src/version.ts");
        const versionFile = await readFile(source, "utf8");
        const version = /UNIVERSE_VERSION = "([\d.]+)"/.exec(versionFile)?.[1];
        if (!version) throw bad("No se encontró la versión.");
        const { major, minor, patch } = parseVersion(version);
        const next = [major, minor, patch + 1].join(".");
        release = "v" + next;
        await writeFile(source, versionFile.replace('"' + version + '"', '"' + next + '"'));
        const log = join(dir, "CHANGELOG.md");
        const previous = await readFile(log, "utf8").catch(() => "");
        await writeFile(
          log,
          "## " + release + "\n\n- " + p.id + " · " + p.title.replace(/[\r\n]/g, " ") + "\n\n" + previous,
        );
        await git.add(["CHANGELOG.md", "packages/shared/src/version.ts"]);
        await git.commit("Publicar " + release);
      }
      if (p.category !== "content" && !p.changes.some((path) => /\.test\.[jt]sx?$/.test(path)))
        throw bad("Faltan pruebas para la propuesta.");
      await manifest(dir, p);
      const artifact = await this.run(dir);
      const name = release ?? p.revision!;
      const location = join(this.artifacts, p.id);
      await mkdir(location, { recursive: true });
      const file = join(location, name + ".tar.gz");
      const signature = sign(
        null,
        Buffer.concat([Buffer.from("universe:" + name + "\n"), artifact]),
        this.key,
      );
      await writeFile(file, artifact);
      await writeFile(file + ".sig", signature.toString("base64"));
      if (release) {
        await git.addTag(release);
        await git.raw(["push", "--atomic", "origin", "HEAD:refs/heads/main", "refs/tags/" + release]);
      }
      return release;
    });
  }
}
