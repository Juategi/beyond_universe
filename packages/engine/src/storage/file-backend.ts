import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import type { KeyValueBackend } from "./kv.js";

/** Backend en disco (Node/Electron/servidor dedicado). Cada clave es un archivo; escritura atómica. */
export class FileBackend implements KeyValueBackend {
  constructor(private readonly root: string) {}

  #path(key: string): string {
    if (!/^[A-Za-z0-9/_-]+$/.test(key) || key.split("/").some((p) => p === "" || p === "." || p === "..")) {
      throw new Error(`Clave no válida: ${key}`);
    }
    return `${join(this.root, ...key.split("/"))}.json`;
  }

  async get(key: string) {
    try {
      return await readFile(this.#path(key), "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async set(key: string, value: string) {
    const path = this.#path(key);
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, value, "utf8");
    await rename(tmp, path);
  }

  async delete(key: string) {
    await rm(this.#path(key), { force: true });
  }

  async keys(prefix: string) {
    const out: string[] = [];
    const walk = async (dir: string) => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.name.endsWith(".json")) {
          out.push(relative(this.root, full).slice(0, -".json".length).split(sep).join("/"));
        }
      }
    };
    await walk(this.root);
    return out.filter((k) => k.startsWith(prefix)).sort();
  }
}
