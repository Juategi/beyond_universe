import { parseWorldDocument, type KeyValueBackend, type WorldDocument } from "@universe/engine/storage";
import type { LocalWorldStore } from "../desktop";
import { z } from "zod";
import { TEMPLATES, type WorldTemplate } from "./templates";

/** Un mundo de la biblioteca local, tal como lo muestra el selector. */
export interface LibraryEntry {
  id: string;
  name: string;
  description: string;
  /** `free` o el id del Game Mode. */
  gameMode: string;
  /** Plantilla de la que salió (para «Restablecer»). */
  template?: string;
  /** false: mundo semilla que todavía no se ha guardado nunca. */
  saved: boolean;
  savedAt?: string;
  revisions: number;
  /** En la papelera desde esta fecha. */
  trashedAt?: string;
  /** No se pudo leer la última revisión. */
  error?: string;
}

export interface LibraryListing {
  worlds: LibraryEntry[];
  trash: LibraryEntry[];
}

/** Error de uso de la biblioteca con un mensaje para el jugador. */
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

/** Normaliza el nombre que escribe el jugador. */
export function normalizeName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) throw new LibraryError("El mundo necesita un nombre.");
  if (clean.length > MAX_NAME) throw new LibraryError(`El nombre no puede pasar de ${MAX_NAME} caracteres.`);
  return clean;
}

/** Id de mundo a partir de su nombre: minúsculas, sin acentos, con guiones. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56)
    .replace(/-+$/, "");
  return slug || "mundo";
}

/**
 * Biblioteca de mundos locales: los mundos guardados en el `WorldStore` más los mundos semilla que aún
 * no se han guardado. Nunca borra un mundo de golpe: primero va a la papelera y solo desde allí se
 * elimina de forma definitiva.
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
   * Versión original de un mundo, para cargarlo la primera vez o para «Restablecer»: la semilla de su
   * plantilla con el id y el nombre del mundo. `null` si no salió de una plantilla (importado).
   */
  async original(id: string, name?: string): Promise<WorldDocument | null> {
    const meta = await this.#meta();
    const template = this.#findTemplate(this.#origin(id, meta.worlds[id]?.template).template);
    if (!template) return null;
    const seed = parseWorldDocument(template.seed);
    return { ...seed, id, name: name ?? seed.name };
  }

  /** Última revisión guardada o, si no hay, la versión original. */
  async document(id: string): Promise<WorldDocument> {
    const doc = (await this.store.load(id)) ?? (await this.original(id));
    if (!doc) throw new LibraryError(`No existe el mundo «${id}».`);
    return doc;
  }

  /** Mundo nuevo a partir de una plantilla. Devuelve su id. */
  async create(templateId: string, name: string): Promise<string> {
    const template = this.#findTemplate(templateId);
    if (!template) throw new LibraryError(`No existe la plantilla «${templateId}».`);
    const clean = normalizeName(name);
    const id = await this.#uniqueId(clean);
    const seed = parseWorldDocument(template.seed);
    await this.store.save({ ...seed, id, name: clean }, `creado desde ${seed.name}`);
    await this.#updateMeta((m) => (m.worlds[id] = { template: template.id }));
    return id;
  }

  /** Copia la última revisión de un mundo en un mundo nuevo. Devuelve su id. */
  async duplicate(sourceId: string, name: string): Promise<string> {
    const source = await this.document(sourceId);
    const clean = normalizeName(name);
    const id = await this.#uniqueId(clean);
    await this.store.save({ ...source, id, name: clean }, `copia de ${source.name}`.slice(0, 80));
    const meta = await this.#meta();
    const template = this.#origin(sourceId, meta.worlds[sourceId]?.template).template;
    await this.#updateMeta((m) => (m.worlds[id] = template ? { template } : {}));
    return id;
  }

  /** Cambia el nombre creando una revisión nueva (las anteriores se conservan). */
  async rename(id: string, name: string): Promise<void> {
    const doc = await this.document(id);
    const clean = normalizeName(name);
    if (clean === doc.name) return;
    await this.store.save({ ...doc, name: clean }, "renombrado");
  }

  /** Añade un mundo importado de un archivo `.world` como mundo nuevo. Devuelve su id. */
  async importWorld(raw: unknown, fileName: string): Promise<string> {
    const doc = parseWorldDocument(raw);
    const taken = await this.#takenIds();
    const id = taken.has(doc.id) ? await this.#uniqueId(doc.name, taken) : doc.id;
    await this.store.save({ ...doc, id }, `importado de ${fileName}`.slice(0, 80));
    await this.#updateMeta((m) => (m.worlds[id] = {}));
    return id;
  }

  /** Lleva un mundo guardado a la papelera. Sigue entero hasta que se elimine de forma definitiva. */
  async trash(id: string): Promise<void> {
    if (!(await this.store.revisions(id)).length)
      throw new LibraryError("Este mundo aún no se ha guardado: no hay nada que llevar a la papelera.");
    const at = this.#now().toISOString();
    await this.#updateMeta((m) => (m.worlds[id] = { ...m.worlds[id], trashedAt: at }));
  }

  async restore(id: string): Promise<void> {
    await this.#updateMeta((m) => {
      const info = m.worlds[id];
      if (info) delete info.trashedAt;
    });
  }

  /** Elimina para siempre un mundo de la papelera, con todas sus revisiones. */
  async purge(id: string): Promise<void> {
    const meta = await this.#meta();
    if (!meta.worlds[id]?.trashedAt)
      throw new LibraryError("Solo se pueden eliminar definitivamente los mundos de la papelera.");
    await this.store.remove(id);
    await this.#updateMeta((m) => delete m.worlds[id]);
  }

  /** Los mundos semilla guardados con su propio id siguen siendo de su plantilla. */
  #origin(id: string, template: string | undefined): { template?: string } {
    const t = template ?? (this.#findTemplate(id) ? id : undefined);
    return t ? { template: t } : {};
  }

  #findTemplate(id: string | undefined): WorldTemplate | undefined {
    return id === undefined ? undefined : this.#templates.find((t) => t.id === id);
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
