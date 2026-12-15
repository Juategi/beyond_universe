import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildPlugin, integrityOf } from "./bin/build.mjs";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function fixture(id: string, source: string, manifest: Record<string, unknown> = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "universe-plugin-"));
  dirs.push(root);
  const dir = path.join(root, id);
  await mkdir(path.join(dir, "src"), { recursive: true });
  await writeFile(
    path.join(dir, "plugin.json"),
    JSON.stringify({
      id,
      version: "1.0.0",
      kind: "system",
      engine: "^0.1.0",
      entry: "dist/index.js",
      ...manifest,
    }),
  );
  await writeFile(path.join(dir, "src/index.ts"), source);
  return dir;
}

describe("universe-plugin build", () => {
  it("empaqueta en CommonJS con el SDK como único import y escribe la huella", async () => {
    const dir = await fixture(
      "demo",
      `import { definePlugin } from "@universe/plugin-sdk";\nconst x: number = 2;\nexport default definePlugin({ onLoad(ctx) { ctx.log(x); } });\n`,
    );
    const { outFile, integrity } = await buildPlugin(dir);
    const code = await readFile(outFile, "utf8");
    expect(code).toContain('require("@universe/plugin-sdk")');
    expect(integrity).toBe(integrityOf(code));
    const meta = JSON.parse(await readFile(path.join(dir, "dist/meta.json"), "utf8"));
    expect(meta).toMatchObject({ id: "demo", version: "1.0.0", integrity });
  });

  it("rechaza imports de Node o de paquetes no permitidos", async () => {
    const dir = await fixture(
      "malo",
      `import { readFileSync } from "node:fs";\nexport default { onLoad() { readFileSync("/etc/passwd"); } };\n`,
    );
    await expect(buildPlugin(dir)).rejects.toThrow(/solo puede importar/);
  });

  it("rechaza manifiestos no válidos o una carpeta que no coincide con el id", async () => {
    const bad = await fixture("raro", `export default {};`, { permissions: ["fs.write"] });
    await expect(buildPlugin(bad)).rejects.toThrow(/plugin.json no es válido/);
    const mismatch = await fixture("carpeta", `export default {};`, { id: "otro" });
    await expect(buildPlugin(mismatch)).rejects.toThrow(/debe llamarse como el id/);
  });
});
