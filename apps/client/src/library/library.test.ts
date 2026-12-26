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

describe("nombres e ids", () => {
  it("convierte nombres en ids válidos", () => {
    expect(slugify("Mi Isla Flotante")).toBe("mi-isla-flotante");
    expect(slugify("  Árbol ñandú!! ")).toBe("arbol-nandu");
    expect(slugify("¿?")).toBe("mundo");
    expect(slugify("x".repeat(80))).toHaveLength(56);
  });

  it("exige un nombre de 1 a 64 caracteres", () => {
    expect(normalizeName("  Dos   espacios ")).toBe("Dos espacios");
    expect(() => normalizeName("   ")).toThrow(LibraryError);
    expect(() => normalizeName("a".repeat(65))).toThrow(LibraryError);
  });
});

describe("WorldLibrary", () => {
  it("sin nada guardado muestra los mundos semilla como originales", async () => {
    const { worlds, trash } = await library.list();
    expect(worlds.slice(0, 2).map((w) => [w.id, w.saved, w.gameMode])).toEqual([
      ["genesis", false, "free"],
      ["circuito", false, "checkpoint-race"],
    ]);
    expect(trash).toEqual([]);
    expect((await library.document("circuito")).gameMode).toBe("checkpoint-race");
  });

  it("conserva los mundos guardados antes de la Fase 5 (espacios genesis y circuito)", async () => {
    await store.save({ ...(await library.document("genesis")), name: "Genesis editado" });
    const { worlds } = await library.list();
    const g = worlds.find((w) => w.id === "genesis");
    expect(g).toMatchObject({ saved: true, revisions: 1, name: "Genesis editado", template: "genesis" });
    expect(worlds.filter((w) => w.id === "genesis")).toHaveLength(1);
  });

  it("crea mundos desde una plantilla con ids únicos", async () => {
    const a = await library.create("genesis", "Mi isla");
    const b = await library.create("circuito", "Mi isla");
    expect([a, b]).toEqual(["mi-isla", "mi-isla-2"]);
    const doc = await library.document(b);
    expect(doc).toMatchObject({ id: "mi-isla-2", name: "Mi isla", gameMode: "checkpoint-race" });
    expect((await store.revisions(b))[0]?.note).toBe("creado desde Circuito");
    // Un nombre que coincide con una plantilla no la pisa.
    expect(await library.create("genesis", "Genesis")).toBe("genesis-2");
  });

  it("rechaza plantillas desconocidas", async () => {
    await expect(library.create("nada", "X")).rejects.toThrow(LibraryError);
  });

  it("renombra creando una revisión nueva", async () => {
    const id = await library.create("genesis", "Viejo");
    await library.rename(id, "Nuevo");
    expect((await library.document(id)).name).toBe("Nuevo");
    expect((await store.revisions(id)).map((r) => r.note)).toEqual(["renombrado", "creado desde Genesis"]);
  });

  it("renombrar un mundo semilla sin guardar lo guarda con su id", async () => {
    await library.rename("genesis", "Mi Genesis");
    expect((await library.list()).worlds.find((w) => w.id === "genesis")).toMatchObject({
      saved: true,
      name: "Mi Genesis",
    });
  });

  it("duplica la última revisión y hereda la plantilla", async () => {
    const id = await library.create("circuito", "Pista");
    await library.rename(id, "Pista A");
    const copy = await library.duplicate(id, "Pista B");
    expect(copy).toBe("pista-b");
    const entry = (await library.list()).worlds.find((w) => w.id === copy);
    expect(entry).toMatchObject({ name: "Pista B", template: "circuito", gameMode: "checkpoint-race" });
    expect((await library.original(copy, "Pista B"))?.name).toBe("Pista B");
  });

  it("la versión original de un mundo derivado es la semilla con su id", async () => {
    const id = await library.create("genesis", "Taller");
    const original = await library.original(id, "Taller");
    expect(original).toMatchObject({ id: "taller", name: "Taller", gameMode: "free" });
    expect(original?.entities.length).toBe(genesis.entities.length);
  });

  it("importa como mundo nuevo sin pisar uno existente", async () => {
    await store.save(await library.document("genesis"));
    const first = await library.importWorld(genesis, "genesis.world");
    expect(first).toBe("genesis-2");
    const fresh = await library.importWorld({ ...genesis, id: "lejano", name: "Lejano" }, "lejano.world");
    expect(fresh).toBe("lejano");
    // Un mundo importado no tiene plantilla: no se puede restablecer.
    expect(await library.original(fresh)).toBeNull();
    expect((await store.revisions(fresh))[0]?.note).toBe("importado de lejano.world");
  });

  it("explica en español un archivo que no es un mundo", async () => {
    await expect(library.importWorld({ hola: 1 }, "x.world")).rejects.toThrow();
    expect(await ids()).toEqual(TEMPLATES.map((t) => t.id));
  });

  it("la papelera oculta sin borrar, y se puede restaurar", async () => {
    const id = await library.create("genesis", "Borrable");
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

  it("solo elimina definitivamente desde la papelera", async () => {
    const id = await library.create("genesis", "Final");
    await expect(library.purge(id)).rejects.toThrow(LibraryError);
    expect(await store.load(id)).not.toBeNull();
    await library.trash(id);
    await library.purge(id);
    expect(await store.load(id)).toBeNull();
    expect(await store.revisions(id)).toEqual([]);
    expect((await library.list()).trash).toEqual([]);
  });

  it("no lleva a la papelera un mundo semilla sin guardar", async () => {
    await expect(library.trash("genesis")).rejects.toThrow(LibraryError);
  });

  it("si se borra un mundo semilla guardado, su original vuelve a aparecer", async () => {
    await store.save(await library.document("circuito"));
    await library.trash("circuito");
    expect(await ids()).toEqual(TEMPLATES.map((t) => t.id).filter((id) => id !== "circuito"));
    await library.purge("circuito");
    expect((await library.list()).worlds.find((w) => w.id === "circuito")?.saved).toBe(false);
  });

  it("unos metadatos dañados no hacen perder mundos", async () => {
    const id = await library.create("genesis", "Resistente");
    await backend.set("library/meta", "{no es json");
    expect(await ids()).toContain(id);
  });
});
