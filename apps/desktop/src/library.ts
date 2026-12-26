import { FileBackend } from "@universe/engine/files";
import { WorldStore, parseWorldDocument } from "@universe/engine/storage";
import { worldId, libraryMeta } from "@universe/protocol";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const metadata = "library/meta";
const call = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("load"), id: worldId, revision: z.int().positive().optional() }),
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.literal("save"), document: z.unknown(), note: z.string().max(256).optional() }),
  z.strictObject({ op: z.literal("remove"), id: worldId }),
  z.strictObject({ op: z.literal("revisions"), id: worldId }),
  z.strictObject({ op: z.literal("getMeta") }),
  z.strictObject({ op: z.literal("setMeta"), value: z.string() }),
]);

export class DiskLibrary {
  private readonly backend: FileBackend;
  private readonly store: WorldStore;
  private queue = Promise.resolve();
  constructor(
    dir: string,
    private seeds: string,
  ) {
    this.backend = new FileBackend(dir);
    this.store = new WorldStore(this.backend);
  }
  // Serializa las escrituras y las lecturas del índice, incluso con varios Ctrl+S seguidos.
  private serial<T>(task: () => Promise<T>) {
    const result = this.queue.then(task);
    this.queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  idle() {
    return this.queue;
  }
  private async meta() {
    const value = await this.backend.get(metadata);
    return libraryMeta.parse(value === null ? { version: 1, worlds: {} } : JSON.parse(value));
  }
  selected(value: unknown) {
    return this.serial(async () => {
      const id = worldId.parse(value);
      if ((await this.meta()).worlds[id]?.trashedAt) throw new Error("Este mundo está en la papelera.");
      const saved = await this.store.load(id);
      const doc =
        saved ?? parseWorldDocument(JSON.parse(await readFile(join(this.seeds, id + ".world.json"), "utf8")));
      if (doc.id !== id) throw new Error("El identificador del mundo no coincide.");
      return doc;
    });
  }
  invoke(value: unknown) {
    return this.serial<unknown>(async () => {
      const q = call.parse(value);
      switch (q.op) {
        case "list":
          return this.store.list();
        case "load":
          return this.store.load(q.id, q.revision);
        case "save":
          return this.store.save(parseWorldDocument(q.document), q.note);
        case "revisions":
          return this.store.revisions(q.id);
        case "remove":
          if (!(await this.meta()).worlds[q.id]?.trashedAt)
            throw new Error("Primero lleva el mundo a la papelera.");
          return this.store.remove(q.id);
        case "getMeta":
          return JSON.stringify(await this.meta());
        case "setMeta":
          return this.backend.set(metadata, JSON.stringify(libraryMeta.parse(JSON.parse(q.value))));
      }
    });
  }
}
