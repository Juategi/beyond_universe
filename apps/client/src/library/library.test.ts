import { MemoryBackend, WorldStore } from "@universe/engine/storage";
import genesis from "@universe/worlds/genesis.world.json";
import { beforeEach, describe, expect, it } from "vitest";
import { LibraryError, normalizeName, slugify, WorldLibrary } from "./library";
import { TEMPLATES } from "./templates";

let backend: MemoryBackend;
let store: WorldStore;
let library: WorldLibrary;
let clock = 0;

beforeEach(() => {
  backend = new MemoryBackend();
  clock = 0;
  const now = () => new Date(Date.UTC(2026, 11, 20, 12, 0, clock++));
  store = new WorldStore(backend, { now });
  library = new WorldLibrary(store, backend, { now });
});

const ids = async () => (await library.list()).worlds.map((w) => w.id);

describe("names and ids", () => {
  it("turns names into valid ids", () => {
    expect(slugify("My Floating Island")).toBe("my-floating-island");
    expect(slugify("  Café Noël, piñata!! ")).toBe("cafe-noel-pinata");
    expect(slugify("?!")).toBe("world");
    expect(slugify("x".repeat(80))).toHaveLength(56);
  });

  it("requires a name of 1 to 64 characters", () => {
    expect(normalizeName("  Two   spaces ")).toBe("Two spaces");
    expect(() => normalizeName("   ")).toThrow(LibraryError);
    expect(() => normalizeName("a".repeat(65))).toThrow(LibraryError);
  });
});

describe("WorldLibrary", () => {
  it("with nothing saved, shows the seed worlds as originals", async () => {
    const { worlds, trash } = await library.list();
    expect(worlds.slice(0, 2).map((w) => [w.id, w.saved, w.gameMode])).toEqual([
      ["genesis", false, "free"],
      ["circuit", false, "checkpoint-race"],
    ]);
    expect(trash).toEqual([]);
    expect((await library.document("circuit")).gameMode).toBe("checkpoint-race");
  });

  it("keeps the worlds saved before Phase 5 (under the ids of the seed worlds)", async () => {
    await store.save({ ...(await library.document("genesis")), name: "Edited Genesis" });
    const { worlds } = await library.list();
    const g = worlds.find((w) => w.id === "genesis");
    expect(g).toMatchObject({ saved: true, revisions: 1, name: "Edited Genesis", template: "genesis" });
    expect(worlds.filter((w) => w.id === "genesis")).toHaveLength(1);
  });

  it("keeps the template of worlds saved with the old id of the circuit", async () => {
    const seed = await library.document("circuit");
    await store.save({ ...seed, id: "circuito", name: "Old circuit" });
    await store.save({ ...seed, id: "track", name: "Track" });
    await backend.set(
      "library/meta",
      JSON.stringify({ version: 1, worlds: { track: { template: "circuito" } } }),
    );
    const { worlds } = await library.list();
    for (const id of ["circuito", "track"]) {
      expect(worlds.find((w) => w.id === id)).toMatchObject({ saved: true, template: "circuit" });
      expect(await library.original(id)).toMatchObject({ id, gameMode: "checkpoint-race" });
    }
  });

  it("creates worlds from a template with unique ids", async () => {
    const a = await library.create("genesis", "My island");
    const b = await library.create("circuit", "My island");
    expect([a, b]).toEqual(["my-island", "my-island-2"]);
    const doc = await library.document(b);
    expect(doc).toMatchObject({ id: "my-island-2", name: "My island", gameMode: "checkpoint-race" });
    expect((await store.revisions(b))[0]?.note).toBe("created from Circuit");
    // A name that matches a template does not overwrite it.
    expect(await library.create("genesis", "Genesis")).toBe("genesis-2");
  });

  it("rejects unknown templates", async () => {
    await expect(library.create("nothing", "X")).rejects.toThrow(LibraryError);
  });

  it("renames by creating a new revision", async () => {
    const id = await library.create("genesis", "Old");
    await library.rename(id, "New");
    expect((await library.document(id)).name).toBe("New");
    expect((await store.revisions(id)).map((r) => r.note)).toEqual(["renamed", "created from Genesis"]);
  });

  it("renaming an unsaved seed world saves it under its id", async () => {
    await library.rename("genesis", "My Genesis");
    expect((await library.list()).worlds.find((w) => w.id === "genesis")).toMatchObject({
      saved: true,
      name: "My Genesis",
    });
  });

  it("duplicates the latest revision and inherits the template", async () => {
    const id = await library.create("circuit", "Track");
    await library.rename(id, "Track A");
    const copy = await library.duplicate(id, "Track B");
    expect(copy).toBe("track-b");
    const entry = (await library.list()).worlds.find((w) => w.id === copy);
    expect(entry).toMatchObject({ name: "Track B", template: "circuit", gameMode: "checkpoint-race" });
    expect((await library.original(copy, "Track B"))?.name).toBe("Track B");
  });

  it("the original version of a derived world is the seed with its id", async () => {
    const id = await library.create("genesis", "Workshop");
    const original = await library.original(id, "Workshop");
    expect(original).toMatchObject({ id: "workshop", name: "Workshop", gameMode: "free" });
    expect(original?.entities.length).toBe(genesis.entities.length);
  });

  it("imports as a new world without overwriting an existing one", async () => {
    await store.save(await library.document("genesis"));
    const first = await library.importWorld(genesis, "genesis.world");
    expect(first).toBe("genesis-2");
    const fresh = await library.importWorld({ ...genesis, id: "distant", name: "Distant" }, "distant.world");
    expect(fresh).toBe("distant");
    // An imported world has no template: it cannot be reset.
    expect(await library.original(fresh)).toBeNull();
    expect((await store.revisions(fresh))[0]?.note).toBe("imported from distant.world");
  });

  it("rejects a file that is not a world with an explanation", async () => {
    await expect(library.importWorld({ hello: 1 }, "x.world")).rejects.toThrow();
    expect(await ids()).toEqual(TEMPLATES.map((t) => t.id));
  });

  it("the trash hides without deleting, and worlds can be restored", async () => {
    const id = await library.create("genesis", "Disposable");
    await library.trash(id);
    let listing = await library.list();
    expect(listing.worlds.map((w) => w.id)).not.toContain(id);
    expect(listing.trash.map((w) => w.id)).toEqual([id]);
    expect(await store.load(id)).not.toBeNull();
    await library.restore(id);
    listing = await library.list();
    expect(listing.worlds.map((w) => w.id)).toContain(id);
    expect(listing.trash).toEqual([]);
  });

  it("only deletes permanently from the trash", async () => {
    const id = await library.create("genesis", "Final");
    await expect(library.purge(id)).rejects.toThrow(LibraryError);
    expect(await store.load(id)).not.toBeNull();
    await library.trash(id);
    await library.purge(id);
    expect(await store.load(id)).toBeNull();
    expect(await store.revisions(id)).toEqual([]);
    expect((await library.list()).trash).toEqual([]);
  });

  it("does not move an unsaved seed world to the trash", async () => {
    await expect(library.trash("genesis")).rejects.toThrow(LibraryError);
  });

  it("if a saved seed world is deleted, its original shows up again", async () => {
    await store.save(await library.document("circuit"));
    await library.trash("circuit");
    expect(await ids()).toEqual(TEMPLATES.map((t) => t.id).filter((id) => id !== "circuit"));
    await library.purge("circuit");
    expect((await library.list()).worlds.find((w) => w.id === "circuit")?.saved).toBe(false);
  });

  it("damaged metadata does not lose worlds", async () => {
    const id = await library.create("genesis", "Resilient");
    await backend.set("library/meta", "{not json");
    expect(await ids()).toContain(id);
  });
});
