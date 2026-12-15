import { parseWorldDocument, type WorldDocument } from "../world-format/document.js";
import type { KeyValueBackend } from "./kv.js";

export interface WorldRevisionInfo {
  revision: number;
  savedAt: string;
  entities: number;
  engine: string;
  note?: string;
}

export interface WorldSummary {
  id: string;
  name: string;
  latest: WorldRevisionInfo;
  revisions: number;
}

interface WorldIndex {
  id: string;
  name: string;
  next: number;
  revisions: WorldRevisionInfo[];
}

export interface WorldStoreOptions {
  /** Revisiones que se conservan por mundo (las más antiguas se eliminan). */
  keep?: number;
  now?: () => Date;
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Guarda mundos como revisiones inmutables: cada `save` crea una revisión nueva y nunca
 * sobrescribe las anteriores, de modo que siempre se puede volver atrás.
 */
export class WorldStore {
  readonly #keep: number;
  readonly #now: () => Date;

  constructor(
    private readonly backend: KeyValueBackend,
    options: WorldStoreOptions = {},
  ) {
    this.#keep = Math.max(1, options.keep ?? 20);
    this.#now = options.now ?? (() => new Date());
  }

  async list(): Promise<WorldSummary[]> {
    const keys = await this.backend.keys("worlds/");
    const ids = keys.filter((k) => k.endsWith("/index")).map((k) => k.split("/")[1]!);
    const out: WorldSummary[] = [];
    for (const id of ids) {
      const index = await this.#index(id);
      const latest = index?.revisions.at(-1);
      if (index && latest) out.push({ id, name: index.name, latest, revisions: index.revisions.length });
    }
    return out.sort((a, b) => b.latest.savedAt.localeCompare(a.latest.savedAt));
  }

  /** Revisiones de un mundo, de la más reciente a la más antigua. */
  async revisions(id: string): Promise<WorldRevisionInfo[]> {
    return [...((await this.#index(id))?.revisions ?? [])].reverse();
  }

  /** Carga la última revisión (o la indicada). Aplica las mejoras de formato pendientes. */
  async load(id: string, revision?: number): Promise<WorldDocument | null> {
    const index = await this.#index(id);
    const rev = revision ?? index?.revisions.at(-1)?.revision;
    if (rev === undefined) return null;
    const raw = await this.backend.get(revKey(id, rev));
    return raw === null ? null : parseWorldDocument(JSON.parse(raw));
  }

  async save(doc: WorldDocument, note?: string): Promise<WorldRevisionInfo> {
    const valid = parseWorldDocument(doc);
    if (!ID_RE.test(valid.id)) throw new Error(`Id de mundo no válido: ${valid.id}`);
    const index = (await this.#index(valid.id)) ?? { id: valid.id, name: valid.name, next: 1, revisions: [] };
    const info: WorldRevisionInfo = {
      revision: index.next,
      savedAt: this.#now().toISOString(),
      entities: valid.entities.length,
      engine: valid.engine,
      ...(note ? { note } : {}),
    };
    // Primero el documento, después el índice: un fallo a mitad nunca deja el índice apuntando a la nada.
    await this.backend.set(revKey(valid.id, info.revision), JSON.stringify(valid));
    index.name = valid.name;
    index.next++;
    index.revisions.push(info);
    const dropped = index.revisions.splice(0, Math.max(0, index.revisions.length - this.#keep));
    await this.backend.set(indexKey(valid.id), JSON.stringify(index));
    for (const old of dropped) await this.backend.delete(revKey(valid.id, old.revision));
    return info;
  }

  /** Elimina un mundo y todas sus revisiones. */
  async remove(id: string): Promise<void> {
    for (const key of await this.backend.keys(`worlds/${id}/`)) await this.backend.delete(key);
  }

  async #index(id: string): Promise<WorldIndex | null> {
    if (!ID_RE.test(id)) return null;
    const raw = await this.backend.get(indexKey(id));
    return raw === null ? null : (JSON.parse(raw) as WorldIndex);
  }
}

const indexKey = (id: string) => `worlds/${id}/index`;
const revKey = (id: string, rev: number) => `worlds/${id}/rev/${String(rev).padStart(6, "0")}`;
