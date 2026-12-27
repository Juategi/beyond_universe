import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import genesis from "@universe/worlds/genesis.world.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { MemoryBackend, parseWorldDocument, WorldStore } from "./index.js";

const here = dirname(fileURLToPath(import.meta.url));

/** Follows relative imports (not `import type`) starting from a file and returns all external modules. */
async function externalImports(entry: string, seen = new Set<string>()): Promise<Set<string>> {
  const out = new Set<string>();
  if (seen.has(entry)) return out;
  seen.add(entry);
  const source = await readFile(entry, "utf8");
  const re = /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gms;
  for (const [, spec] of source.matchAll(re)) {
    if (!spec) continue;
    if (spec.startsWith(".")) {
      const next = resolve(dirname(entry), spec.replace(/\.js$/, ".ts"));
      for (const dep of await externalImports(next, seen)) out.add(dep);
    } else out.add(spec);
  }
  return out;
}

describe("@universe/engine/storage", () => {
  it("does not pull in Babylon or Havok (the menu imports it without downloading the engine)", async () => {
    const deps = await externalImports(resolve(here, "index.ts"));
    expect([...deps].filter((d) => d.startsWith("@babylonjs"))).toEqual([]);
    expect([...deps]).toContain("zod");
  });

  it("saves and loads a world with what it exports", async () => {
    const store = new WorldStore(new MemoryBackend());
    await store.save(parseWorldDocument(genesis));
    expect((await store.load("genesis"))?.name).toBe("Genesis");
  });
});
