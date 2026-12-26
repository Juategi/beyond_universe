import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { WorldStore, type KeyValueBackend, type WorldDocument } from "@universe/engine";
import { randomUUID } from "node:crypto";

class Backend implements KeyValueBackend {
  constructor(readonly db: DatabaseSync) {}
  async get(key: string) {
    return (
      (this.db.prepare("select value from kv where key=?").get(key)?.value as string | undefined) ?? null
    );
  }
  async set(key: string, value: string) {
    this.db.prepare("insert or replace into kv values(?,?)").run(key, value);
  }
  async delete(key: string) {
    this.db.prepare("delete from kv where key=?").run(key);
  }
  async keys(prefix: string) {
    return this.db
      .prepare("select key from kv where key like ?")
      .all(prefix + "%")
      .map((row) => String(row.key));
  }
}

/** Una base por mundo. Los backups no se mezclan con las revisiones del editor. */
export class Storage {
  private readonly db: DatabaseSync;
  readonly worlds: WorldStore;
  private queue = Promise.resolve();
  private readonly folder: string;
  constructor(
    readonly id: string,
    dir?: string,
  ) {
    this.folder = dir ? join(dir, id) : "";
    if (dir) mkdirSync(this.folder, { recursive: true });
    this.db = new DatabaseSync(dir ? join(this.folder, "world.sqlite") : ":memory:");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS bans(id TEXT PRIMARY KEY)",
    );
    this.worlds = new WorldStore(new Backend(this.db));
  }
  banned(id: string) {
    return !!this.db.prepare("select id from bans where id=?").get(id);
  }
  ban(id: string, active: boolean) {
    this.db.prepare(active ? "insert or ignore into bans values(?)" : "delete from bans where id=?").run(id);
  }
  save(doc: WorldDocument, note: string, keep?: number) {
    const job = this.queue.then(async () => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        await this.worlds.save(doc, note);
        this.db.exec("COMMIT");
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
      if (keep && this.folder) this.backup(keep);
    });
    this.queue = job.catch(() => {});
    return job;
  }
  backup(keep: number) {
    if (!this.folder) return;
    const file = join(this.folder, "backup-" + Date.now() + "-" + randomUUID() + ".sqlite");
    this.db.prepare("VACUUM INTO ?").run(file);
    const files = readdirSync(this.folder)
      .filter((f) => /^backup-\d{13}-[\da-f-]{36}\.sqlite$/.test(f))
      .sort()
      .reverse();
    for (const old of files.slice(keep)) unlinkSync(join(this.folder, old));
  }
  async restore(file: string) {
    const source = new DatabaseSync(file, { readOnly: true });
    try {
      const doc = await new WorldStore(new Backend(source)).load(this.id);
      if (!doc || doc.id !== this.id) throw new Error("La copia no contiene este mundo.");
      if (await this.worlds.load(this.id)) this.backup(Infinity);
      await this.save(doc, "Restaurado desde una copia");
    } finally {
      source.close();
    }
  }
  async close() {
    await this.queue;
    this.db.close();
  }
}
