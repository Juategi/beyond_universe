import { parseWorldDocument, type KeyValueBackend, type WorldDocument } from "@universe/engine/storage";
import type { LocalWorldStore } from "../desktop";
import { z } from "zod";
import { TEMPLATES, type WorldTemplate } from "./templates";

/** A world in the local library, as the selector shows it. */
export interface LibraryEntry {
  id: string;
  name: string;
  description: string;
  /** `free` or the Game Mode id. */
  gameMode: string;
  /** Template it came from (for "Reset"). */
  template?: string;
  /** false: seed world that has never been saved. */
  saved: boolean;
  savedAt?: string;
  revisions: number;
  /** In the trash since this date. */
  trashedAt?: string;
  /** The latest revision could not be read. */
  error?: string;
}

export interface LibraryListing {
  worlds: LibraryEntry[];
  trash: LibraryEntry[];
}

/** Library usage error with a message for the player. */
export class LibraryError extends Error {}

const META_KEY = "library/meta";
const metaSchema = z.object({
  version: z.literal(1),
  worlds: z.record(
    z.string(),
    z.object({ template: z.string().optional(), trashedAt: z.string().optional() }),
  ),
});
type Meta = z.infer<typeof metaSchema>;
const emptyMeta = (): Meta => ({ version: 1, worlds: {} });

const MAX_NAME = 64;
/** Templates that changed id. Worlds saved with the old one still belong to them. */
const RENAMED_TEMPLATES = new Map([["circuito", "circuit"]]);

/** Normalizes the name the player types. */
export function normalizeName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) throw new LibraryError("The world needs a name.");
  if (clean.length > MAX_NAME)
    throw new LibraryError(`The name cannot be longer than ${MAX_NAME} characters.`);
  return clean;
}

/** World id derived from its name: lowercase, no accents, with hyphens. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56)
    .replace(/-+$/, "");
  return slug || "world";
}

/**
 * Local world library: the worlds saved in the `WorldStore` plus the seed worlds that have not been saved
 * yet. It never deletes a world outright: it goes to the trash first, and only from there is it permanently
 * deleted.
 */
export class WorldLibrary {
  readonly #now: () => Date;
  readonly #templates: WorldTemplate[];

  constructor(
    private readonly store: LocalWorldStore,
    private readonly backend: Pick<KeyValueBackend, "get" | "set">,
    options: { now?: () => Date; templates?: WorldTemplate[] } = {},
  ) {
    this.#now = options.now ?? (() => new Date());
    this.#templates = options.templates ?? TEMPLATES;
  }

  async list(): Promise<LibraryListing> {
    const meta = await this.#meta();
    const summaries = await this.store.list();
    const entries: LibraryEntry[] = [];
    for (const s of summaries) {
      const info = meta.worlds[s.id];
      const base = {
        id: s.id,
        name: s.name,
        saved: true,
        savedAt: s.latest.savedAt,
        revisions: s.revisions,
        ...this.#origin(s.id, info?.template),
        ...(info?.trashedAt ? { trashedAt: info.trashedAt } : {}),
      };
      try {
        const doc = await this.store.load(s.id);
        entries.push({ ...base, description: doc?.description ?? "", gameMode: doc?.gameMode ?? "free" });
      } catch (err) {
        entries.push({ ...base, description: "", gameMode: "free", error: (err as Error).message });
      }
    }
    const savedIds = new Set(summaries.map((s) => s.id));
    for (const t of this.#templates) {
      if (savedIds.has(t.id)) continue;
      const doc = parseWorldDocument(t.seed);
      entries.push({
        id: t.id,
        name: doc.name,
        description: t.description,
        gameMode: doc.gameMode,
        template: t.id,
        saved: false,
        revisions: 0,
      });
    }
    return {
      worlds: entries.filter((e) => !e.trashedAt),
      trash: entries
        .filter((e) => e.trashedAt)
        .sort((a, b) => (b.trashedAt ?? "").localeCompare(a.trashedAt ?? "")),
    };
  }

  /**
   * Original version of a world, to load it the first time or for "Reset": the seed of its template with the
   * world's id and name. `null` if it did not come from a template (imported).
   */
  async original(id: string, name?: string): Promise<WorldDocument | null> {
    const meta = await this.#meta();
    const template = this.#findTemplate(this.#origin(id, meta.worlds[id]?.template).template);
    if (!template) return null;
    const seed = parseWorldDocument(template.seed);
    return { ...seed, id, name: name ?? seed.name };
  }

  /** Latest saved revision or, if there is none, the original version. */
  async document(id: string): Promise<WorldDocument> {
    const doc = (await this.store.load(id)) ?? (await this.original(id));
    if (!doc) throw new LibraryError(`The world “${id}” does not exist.`);
    return doc;
  }

  /** New world from a template. Returns its id. */
  async create(templateId: string, name: string): Promise<string> {
    const template = this.#findTemplate(templateId);
    if (!template) throw new LibraryError(`The template “${templateId}” does not exist.`);
    const clean = normalizeName(name);
    const id = await this.#uniqueId(clean);
    const seed = parseWorldDocument(template.seed);
    await this.store.save({ ...seed, id, name: clean }, `created from ${seed.name}`);
    await this.#updateMeta((m) => (m.worlds[id] = { template: template.id }));
    return id;
  }

  /** Copies the latest revision of a world into a new world. Returns its id. */
  async duplicate(sourceId: string, name: string): Promise<string> {
    const source = await this.document(sourceId);
    const clean = normalizeName(name);
    const id = await this.#uniqueId(clean);
    await this.store.save({ ...source, id, name: clean }, `copy of ${source.name}`.slice(0, 80));
    const meta = await this.#meta();
    const template = this.#origin(sourceId, meta.worlds[sourceId]?.template).template;
    await this.#updateMeta((m) => (m.worlds[id] = template ? { template } : {}));
    return id;
  }

  /** Changes the name by creating a new revision (the earlier ones are kept). */
  async rename(id: string, name: string): Promise<void> {
    const doc = await this.document(id);
    const clean = normalizeName(name);
    if (clean === doc.name) return;
    await this.store.save({ ...doc, name: clean }, "renamed");
  }

  /** Adds a world imported from a `.world` file as a new world. Returns its id. */
  async importWorld(raw: unknown, fileName: string): Promise<string> {
    const doc = parseWorldDocument(raw);
    const taken = await this.#takenIds();
    const id = taken.has(doc.id) ? await this.#uniqueId(doc.name, taken) : doc.id;
    await this.store.save({ ...doc, id }, `imported from ${fileName}`.slice(0, 80));
    await this.#updateMeta((m) => (m.worlds[id] = {}));
    return id;
  }

  /** Moves a saved world to the trash. It stays intact until it is permanently deleted. */
  async trash(id: string): Promise<void> {
    if (!(await this.store.revisions(id)).length)
      throw new LibraryError("This world has not been saved yet: there is nothing to move to the trash.");
    const at = this.#now().toISOString();
    await this.#updateMeta((m) => (m.worlds[id] = { ...m.worlds[id], trashedAt: at }));
  }

  async restore(id: string): Promise<void> {
    await this.#updateMeta((m) => {
      const info = m.worlds[id];
      if (info) delete info.trashedAt;
    });
  }

  /** Permanently deletes a world from the trash, with all its revisions. */
  async purge(id: string): Promise<void> {
    const meta = await this.#meta();
    if (!meta.worlds[id]?.trashedAt)
      throw new LibraryError("Only worlds in the trash can be permanently deleted.");
    await this.store.remove(id);
    await this.#updateMeta((m) => delete m.worlds[id]);
  }

  /** Seed worlds saved under their own id still belong to their template. */
  #origin(id: string, template: string | undefined): { template?: string } {
    const t = this.#findTemplate(template ?? id)?.id ?? template;
    return t ? { template: t } : {};
  }

  #findTemplate(id: string | undefined): WorldTemplate | undefined {
    if (id === undefined) return undefined;
    const current = RENAMED_TEMPLATES.get(id) ?? id;
    return this.#templates.find((t) => t.id === current);
  }

  async #takenIds(): Promise<Set<string>> {
    const meta = await this.#meta();
    return new Set([
      ...(await this.store.list()).map((s) => s.id),
      ...this.#templates.map((t) => t.id),
      ...Object.keys(meta.worlds),
    ]);
  }

  async #uniqueId(name: string, taken?: Set<string>): Promise<string> {
    const used = taken ?? (await this.#takenIds());
    const base = slugify(name);
    if (!used.has(base)) return base;
    for (let n = 2; ; n++) {
      const candidate = `${base}-${n}`;
      if (!used.has(candidate)) return candidate;
    }
  }

  async #meta(): Promise<Meta> {
    const raw = await this.backend.get(META_KEY);
    if (raw === null) return emptyMeta();
    try {
      const parsed = metaSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : emptyMeta();
    } catch {
      return emptyMeta();
    }
  }

  async #updateMeta(change: (meta: Meta) => unknown): Promise<void> {
    const meta = await this.#meta();
    change(meta);
    await this.backend.set(META_KEY, JSON.stringify(meta));
  }
}
