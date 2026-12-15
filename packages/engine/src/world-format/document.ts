import { z } from "zod";
import { hexColor, vec3 } from "../components/core.js";
import type { Entity } from "../ecs/component.js";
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
  gameMode: z.string().default("free"),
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
  orphaned: LoadIssue[];
}

export function parseWorldDocument(input: unknown): WorldDocument {
  return worldDocumentSchema.parse(input);
}

/**
 * Carga las entidades de un documento en un mundo vacío.
 * Los componentes desconocidos, de otra versión o con datos no válidos no se descartan:
 * se guardan como huérfanos y se vuelven a escribir al guardar.
 */
export function loadWorldDocument(doc: WorldDocument, world: World): LoadReport {
  const report: LoadReport = { entities: 0, components: 0, orphaned: [] };
  for (const entry of doc.entities) {
    const entity = world.create({ id: entry.id });
    report.entities++;
    for (const [name, { v, data }] of Object.entries(entry.components)) {
      const type = world.registry.get(name);
      let reason: string | null = null;
      if (!type) reason = "Componente desconocido (¿falta el plugin?)";
      else if (type.version !== v)
        reason = `Versión ${v} guardada, ${type.version} esperada (migración pendiente)`;
      else {
        try {
          world.add(entity, type, data as never);
          report.components++;
        } catch (err) {
          reason = `Datos no válidos: ${(err as Error).message}`;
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
