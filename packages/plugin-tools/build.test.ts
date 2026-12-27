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
  it("bundles as CommonJS with the SDK as the only import and writes the integrity hash", async () => {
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

  it("rejects imports from Node or from packages that are not allowed", async () => {
    const dir = await fixture(
      "bad",
      `import { readFileSync } from "node:fs";\nexport default { onLoad() { readFileSync("/etc/passwd"); } };\n`,
    );
    await expect(buildPlugin(dir)).rejects.toThrow(/can only import/);
  });

  it("rejects invalid manifests or a folder that does not match the id", async () => {
    const bad = await fixture("odd", `export default {};`, { permissions: ["fs.write"] });
    await expect(buildPlugin(bad)).rejects.toThrow(/plugin.json is not valid/);
    const mismatch = await fixture("folder", `export default {};`, { id: "other" });
    await expect(buildPlugin(mismatch)).rejects.toThrow(/must be named after the plugin id/);
  });
});
