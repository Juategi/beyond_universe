import { z } from "zod";
import { hexColor, vec3 } from "../components/core.js";
import { migrateComponentData, MigrationError, type Entity } from "../ecs/component.js";
import type { World } from "../ecs/world.js";

export const WORLD_FORMAT = "universe.world";
export const WORLD_FORMAT_VERSION = 1;

export const worldSettingsSchema = z.object({
  gravity: vec3.default([0, -9.81, 0]),
  skyColor: hexColor.default("#0a0d14"),
  ambientIntensity: z.number().min(0).max(4).default(0.8),
  sunIntensity: z.number().min(0).max(10).default(0.6),
  /** Altura bajo la cual un personaje vuelve al punto de aparición (red de seguridad, no es una mecánica). */
  killZ: z.number().default(-50),
});
export type WorldSettings = z.infer<typeof worldSettingsSchema>;

const serializedComponentSchema = z.object({
  v: z.number().int().positive(),
  data: z.unknown(),
});

export const worldDocumentSchema = z.object({
  format: z.literal(WORLD_FORMAT),
  formatVersion: z.literal(WORLD_FORMAT_VERSION),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  name: z.string().min(1).max(64),
  description: z.string().max(500).default(""),
  /** Versión del motor que escribió el documento. */
  engine: z.string(),
  /** Id del Game Mode (un plugin `kind: "gamemode"` del lockfile) o `free` para modo libre. */
  gameMode: z.string().default("free"),
  /** Reglas del Game Mode; las valida el propio Game Mode con su esquema. */
  rules: z.record(z.string(), z.unknown()).default({}),
  plugins: z.record(z.string(), z.string()).default({}),
  settings: worldSettingsSchema.prefault({}),
  entities: z.array(
    z.object({
      id: z.number().int().positive(),
      components: z.record(z.string(), serializedComponentSchema),
    }),
  ),
});

export type WorldDocument = z.infer<typeof worldDocumentSchema>;
export type WorldDocumentInput = z.input<typeof worldDocumentSchema>;
export type WorldMeta = Omit<WorldDocument, "format" | "formatVersion" | "entities">;

export interface LoadIssue {
  entity: Entity;
  component: string;
  reason: string;
}

export interface LoadReport {
  entities: number;
  components: number;
  /** Componentes que se cargaron tras aplicar migraciones. */
  migrated: { entity: Entity; component: string; from: number; to: number }[];
  orphaned: LoadIssue[];
}

export class WorldFormatError extends Error {}

/**
 * Mejoras del formato de documento: `FORMAT_UPGRADES[n]` convierte un documento v`n` en v`n + 1`.
 * Vacío mientras solo exista la v1; se rellena cuando cambie la estructura del documento.
 */
const FORMAT_UPGRADES: Record<number, (doc: Record<string, unknown>) => Record<string, unknown>> = {};

/** Lleva un documento de cualquier versión de formato conocida a la actual, sin modificar el original. */
export function upgradeWorldDocument(input: unknown): unknown {
  if (typeof input !== "object" || input === null) throw new WorldFormatError("El documento no es un objeto");
  let doc = structuredClone(input) as Record<string, unknown>;
  const version = doc.formatVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return doc;
  if (version > WORLD_FORMAT_VERSION) {
    throw new WorldFormatError(
      `El mundo usa el formato v${version}, más nuevo que el v${WORLD_FORMAT_VERSION} de este motor. Actualiza el juego.`,
    );
  }
  for (let v = version; v < WORLD_FORMAT_VERSION; v++) {
    const upgrade = FORMAT_UPGRADES[v];
    if (!upgrade) throw new WorldFormatError(`Falta la conversión del formato v${v} a v${v + 1}`);
    doc = { ...upgrade(doc), formatVersion: v + 1 };
  }
  return doc;
}

/** Valida un documento de mundo. Los errores se explican en texto legible (`WorldFormatError`). */
export function parseWorldDocument(input: unknown): WorldDocument {
  const result = worldDocumentSchema.safeParse(upgradeWorldDocument(input));
  if (result.success) return result.data;
  const issues = result.error.issues;
  const details = issues
    .slice(0, 4)
    .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`)
    .join("; ");
  const more = issues.length > 4 ? ` (y ${issues.length - 4} problemas más)` : "";
  throw new WorldFormatError(`No es un documento de mundo válido. ${details}${more}`);
}

/**
 * Carga las entidades de un documento en un mundo vacío.
 * Los componentes desconocidos, de otra versión o con datos no válidos no se descartan:
 * se guardan como huérfanos y se vuelven a escribir al guardar.
 */
export function loadWorldDocument(doc: WorldDocument, world: World): LoadReport {
  const report: LoadReport = { entities: 0, components: 0, migrated: [], orphaned: [] };
  for (const entry of doc.entities) {
    const entity = world.create({ id: entry.id });
    report.entities++;
    for (const [name, { v, data }] of Object.entries(entry.components)) {
      const type = world.registry.get(name);
      let reason: string | null = null;
      if (!type) reason = "Componente desconocido (¿falta el plugin?)";
      else {
        try {
          const current = v === type.version ? data : migrateComponentData(type, v, data);
          world.add(entity, type, current as never);
          report.components++;
          if (v !== type.version)
            report.migrated.push({ entity, component: name, from: v, to: type.version });
        } catch (err) {
          reason =
            err instanceof MigrationError ? err.message : `Datos no válidos: ${(err as Error).message}`;
        }
      }
      if (reason) {
        world.addOrphan(entity, name, { version: v, data, reason });
        report.orphaned.push({ entity, component: name, reason });
      }
    }
  }
  return report;
}

/** Serializa el mundo (sin entidades transitorias). Los huérfanos se conservan intactos. */
export function serializeWorld(world: World, meta: WorldMeta): WorldDocument {
  const entities: WorldDocument["entities"] = [];
  for (const entity of world.entities()) {
    if (world.isTransient(entity)) continue;
    const components: Record<string, { v: number; data: unknown }> = {};
    for (const [name, orphan] of world.orphansOf(entity))
      components[name] = { v: orphan.version, data: orphan.data };
    for (const { name, data } of world.componentsOf(entity)) {
      const type = world.registry.get(name);
      if (type) components[name] = { v: type.version, data: structuredClone(data) };
    }
    entities.push({ id: entity, components });
  }
  return { format: WORLD_FORMAT, formatVersion: WORLD_FORMAT_VERSION, ...structuredClone(meta), entities };
}
