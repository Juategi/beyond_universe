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
  ["memory", async () => new MemoryBackend()],
  ["IndexedDB", async () => new IndexedDBBackend(`test-${dbCounter++}`)],
  [
    "files",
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
  it("returns null if the world does not exist", async () => {
    const store = new WorldStore(await make());
    expect(await store.load("genesis")).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  it("each save creates a new revision without touching the previous ones", async () => {
    let t = 0;
    const store = new WorldStore(await make(), { now: () => new Date(Date.UTC(2026, 11, 15, 12, 0, t++)) });
    const r1 = await store.save(withName("One"));
    const r2 = await store.save(withName("Two"), "second");
    expect([r1.revision, r2.revision]).toEqual([1, 2]);
    expect((await store.load("genesis"))?.name).toBe("Two");
    expect((await store.load("genesis", 1))?.name).toBe("One");
    expect((await store.revisions("genesis")).map((r) => r.revision)).toEqual([2, 1]);
    expect((await store.revisions("genesis"))[0]?.note).toBe("second");
    const [summary] = await store.list();
    expect(summary).toMatchObject({ id: "genesis", name: "Two", revisions: 2 });
  });

  it("keeps only the last N revisions", async () => {
    const store = new WorldStore(await make(), { keep: 3 });
    for (let i = 1; i <= 5; i++) await store.save(withName(`v${i}`));
    expect((await store.revisions("genesis")).map((r) => r.revision)).toEqual([5, 4, 3]);
    expect(await store.load("genesis", 1)).toBeNull();
  });

  it("the loaded document is identical to the saved one", async () => {
    const store = new WorldStore(await make());
    await store.save(base);
    expect(await store.load("genesis")).toEqual(base);
  });

  it("removes a world with all its revisions", async () => {
    const store = new WorldStore(await make());
    await store.save(base);
    await store.save(base);
    await store.remove("genesis");
    expect(await store.load("genesis")).toBeNull();
    expect(await store.list()).toEqual([]);
  });
});

describe("FileBackend", () => {
  it("rejects keys that escape the directory", async () => {
    const backend = new FileBackend(join(tmpdir(), "not-used"));
    await expect(backend.set("../outside", "x")).rejects.toThrow();
    await expect(backend.get("a/../../b")).rejects.toThrow();
  });
});
