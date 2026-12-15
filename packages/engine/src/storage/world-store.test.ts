import "fake-indexeddb/auto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import genesis from "@universe/worlds/genesis.world.json" with { type: "json" };
import { afterAll, describe, expect, it } from "vitest";
import { parseWorldDocument } from "../world-format/document.js";
import { FileBackend } from "./file-backend.js";
import { IndexedDBBackend, MemoryBackend, type KeyValueBackend } from "./kv.js";
import { WorldStore } from "./world-store.js";

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

let dbCounter = 0;
const backends: [string, () => Promise<KeyValueBackend>][] = [
  ["memoria", async () => new MemoryBackend()],
  ["IndexedDB", async () => new IndexedDBBackend(`test-${dbCounter++}`)],
  [
    "archivos",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "universe-store-"));
      dirs.push(dir);
      return new FileBackend(dir);
    },
  ],
];

const base = parseWorldDocument(genesis);
const withName = (name: string) => ({ ...structuredClone(base), name });

describe.each(backends)("WorldStore (%s)", (_label, make) => {
  it("devuelve null si el mundo no existe", async () => {
    const store = new WorldStore(await make());
    expect(await store.load("genesis")).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  it("cada guardado crea una revisión nueva sin tocar las anteriores", async () => {
    let t = 0;
    const store = new WorldStore(await make(), { now: () => new Date(Date.UTC(2026, 11, 15, 12, 0, t++)) });
    const r1 = await store.save(withName("Uno"));
    const r2 = await store.save(withName("Dos"), "segunda");
    expect([r1.revision, r2.revision]).toEqual([1, 2]);
    expect((await store.load("genesis"))?.name).toBe("Dos");
    expect((await store.load("genesis", 1))?.name).toBe("Uno");
    expect((await store.revisions("genesis")).map((r) => r.revision)).toEqual([2, 1]);
    expect((await store.revisions("genesis"))[0]?.note).toBe("segunda");
    const [summary] = await store.list();
    expect(summary).toMatchObject({ id: "genesis", name: "Dos", revisions: 2 });
  });

  it("conserva solo las últimas N revisiones", async () => {
    const store = new WorldStore(await make(), { keep: 3 });
    for (let i = 1; i <= 5; i++) await store.save(withName(`v${i}`));
    expect((await store.revisions("genesis")).map((r) => r.revision)).toEqual([5, 4, 3]);
    expect(await store.load("genesis", 1)).toBeNull();
  });

  it("el documento cargado es idéntico al guardado", async () => {
    const store = new WorldStore(await make());
    await store.save(base);
    expect(await store.load("genesis")).toEqual(base);
  });

  it("elimina un mundo con todas sus revisiones", async () => {
    const store = new WorldStore(await make());
    await store.save(base);
    await store.save(base);
    await store.remove("genesis");
    expect(await store.load("genesis")).toBeNull();
    expect(await store.list()).toEqual([]);
  });
});

describe("FileBackend", () => {
  it("rechaza claves que escapan del directorio", async () => {
    const backend = new FileBackend(join(tmpdir(), "no-se-usa"));
    await expect(backend.set("../fuera", "x")).rejects.toThrow();
    await expect(backend.get("a/../../b")).rejects.toThrow();
  });
});
