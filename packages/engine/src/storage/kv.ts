/** Minimal key-value store that `WorldStore` is built on. Keys use `/` as a separator. */
export interface KeyValueBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Keys that start with `prefix`. */
  keys(prefix: string): Promise<string[]>;
}

export class MemoryBackend implements KeyValueBackend {
  readonly #data = new Map<string, string>();

  async get(key: string) {
    return this.#data.get(key) ?? null;
  }
  async set(key: string, value: string) {
    this.#data.set(key, value);
  }
  async delete(key: string) {
    this.#data.delete(key);
  }
  async keys(prefix: string) {
    return [...this.#data.keys()].filter((k) => k.startsWith(prefix));
  }
}

/** Browser IndexedDB (a single key → text object store). */
export class IndexedDBBackend implements KeyValueBackend {
  readonly #db: Promise<IDBDatabase>;

  constructor(
    dbName = "universe",
    private readonly storeName = "kv",
    factory: IDBFactory = globalThis.indexedDB,
  ) {
    if (!factory) throw new Error("IndexedDB is not available in this environment");
    this.#db = new Promise((resolve, reject) => {
      const req = factory.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(storeName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async #tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.#db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, mode);
      const req = fn(tx.objectStore(this.storeName));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted"));
    });
  }

  async get(key: string) {
    const value = await this.#tx("readonly", (s) => s.get(key));
    return typeof value === "string" ? value : null;
  }
  async set(key: string, value: string) {
    await this.#tx("readwrite", (s) => s.put(value, key));
  }
  async delete(key: string) {
    await this.#tx("readwrite", (s) => s.delete(key));
  }
  async keys(prefix: string) {
    const range = IDBKeyRange.bound(prefix, `${prefix}￿`);
    const keys = await this.#tx("readonly", (s) => s.getAllKeys(range));
    return keys.map(String);
  }

  async close(): Promise<void> {
    (await this.#db).close();
  }
}
