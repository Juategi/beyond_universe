import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, basename } from "node:path";
import electron from "electron";
if (process.platform !== "win32" || process.arch !== "x64")
  throw new Error("Este paquete requiere Windows y Node x64.");
const root = resolve(import.meta.dirname, "../..");
const dist = join(root, "dist");
const staging = await mkdtemp(join(tmpdir(), "universe-pack-"));
const copy = (from, to, filter) => cp(from, to, { recursive: true, filter });
const manifest = async (file) => JSON.parse(await readFile(file, "utf8"));
const server = "apps/dedicated-server";
const packages = ["engine", "plugin-runtime", "plugin-sdk", "protocol", "shared"].map(
  (name) => "packages/" + name,
);
const plugins = [];
for (const group of ["plugins", "gamemodes"]) {
  for (const entry of await readdir(join(root, group), { withFileTypes: true }))
    if (entry.isDirectory()) plugins.push(group + "/" + entry.name);
}

try {
  const license = await fetch(
    "https://raw.githubusercontent.com/nodejs/node/" + process.version + "/LICENSE",
    { signal: AbortSignal.timeout(20000) },
  );
  if (!license.ok) throw new Error("No se pudo obtener la licencia de Node " + process.version);
  // Instala el árbol de producción en un directorio vacío, fuera del repositorio.
  for (const path of [
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ...[server, ...packages, ...plugins, "worlds"].map((pkg) => pkg + "/package.json"),
  ]) {
    await copy(join(root, path), join(staging, path));
  }
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      "--filter",
      "@universe/dedicated-server...",
      "install",
      "--prod",
      "--frozen-lockfile",
      "--ignore-scripts",
      "--config.node-linker=hoisted",
    ],
    { cwd: staging, windowsHide: true, stdio: "inherit" },
  );
  await mkdir(dist, { recursive: true });
  const out = await mkdtemp(join(dist, "Universe-win32-x64-"));
  const app = join(out, "resources/app");
  await copy(dirname(electron), out, (file) => basename(file) !== "default_app.asar");
  await rename(join(out, "electron.exe"), join(out, "Universe.exe"));
  await mkdir(app, { recursive: true });
  await copy(process.execPath, join(app, "node.exe"));
  await writeFile(join(app, "LICENSE-node.txt"), await license.text());
  const { version } = await manifest(join(root, "package.json"));
  await writeFile(
    join(app, "package.json"),
    JSON.stringify({
      name: "universe",
      productName: "Universe",
      version,
      type: "module",
      main: "apps/desktop/dist/main.js",
    }),
  );
  // Los enlaces de pnpm al workspace dejarían de funcionar al mover la carpeta.
  await copy(
    join(staging, "node_modules"),
    join(app, "node_modules"),
    async (file) =>
      ![".bin", ".pnpm", "@universe", ".modules.yaml", ".pnpm-workspace-state-v1.json"].includes(
        basename(file),
      ) && !(await lstat(file)).isSymbolicLink(),
  );
  for (const pkg of packages) {
    const dest = join(app, "node_modules/@universe", basename(pkg));
    for (const path of ["package.json", "dist"]) await copy(join(root, pkg, path), join(dest, path));
  }
  for (const path of [
    "apps/desktop/dist",
    server + "/dist",
    ...plugins.flatMap((pkg) => [pkg + "/plugin.json", pkg + "/dist"]),
  ]) {
    await copy(join(root, path), join(app, path), (file) => !file.endsWith(".map"));
  }
  await copy(
    join(root, "apps/client/node_modules/.universe-workshop"),
    join(app, "apps/client/dist"),
    (file) => !file.endsWith(".map"),
  );
  for (const file of await readdir(join(root, "worlds")))
    if (file.endsWith(".world.json")) await copy(join(root, "worlds", file), join(app, "worlds", file));
  console.log("Aplicación disponible en", join(out, "Universe.exe"));
} finally {
  await rm(staging, { recursive: true, force: true, maxRetries: 3 });
}
