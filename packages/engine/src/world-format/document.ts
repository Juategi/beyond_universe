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
  /** Height below which a character returns to the spawn point (a safety net, not a mechanic). */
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
  /** Version of the engine that wrote the document. */
  engine: z.string(),
  /** Id of the Game Mode (a `kind: "gamemode"` plugin from the lockfile) or `free` for free mode. */
  gameMode: z.string().default("free"),
  /** Game Mode rules; the Game Mode itself validates them with its schema. */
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
  /** Components that were loaded after applying migrations. */
  migrated: { entity: Entity; component: string; from: number; to: number }[];
  orphaned: LoadIssue[];
}

export class WorldFormatError extends Error {}

/**
 * Document format upgrades: `FORMAT_UPGRADES[n]` converts a v`n` document to v`n + 1`.
 * Empty while only v1 exists; it gets filled in when the document structure changes.
 */
const FORMAT_UPGRADES: Record<number, (doc: Record<string, unknown>) => Record<string, unknown>> = {};

/** Brings a document from any known format version to the current one, without modifying the original. */
export function upgradeWorldDocument(input: unknown): unknown {
  if (typeof input !== "object" || input === null)
    throw new WorldFormatError("The document is not an object");
  let doc = structuredClone(input) as Record<string, unknown>;
  const version = doc.formatVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return doc;
  if (version > WORLD_FORMAT_VERSION) {
    throw new WorldFormatError(
      `The world uses format v${version}, newer than this engine's v${WORLD_FORMAT_VERSION}. Update the game.`,
    );
  }
  for (let v = version; v < WORLD_FORMAT_VERSION; v++) {
    const upgrade = FORMAT_UPGRADES[v];
    if (!upgrade) throw new WorldFormatError(`Missing format conversion from v${v} to v${v + 1}`);
    doc = { ...upgrade(doc), formatVersion: v + 1 };
  }
  return doc;
}

/** Validates a world document. Errors are explained in readable text (`WorldFormatError`). */
export function parseWorldDocument(input: unknown): WorldDocument {
  const result = worldDocumentSchema.safeParse(upgradeWorldDocument(input));
  if (result.success) return result.data;
  const issues = result.error.issues;
  const details = issues
    .slice(0, 4)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
  const more = issues.length > 4 ? ` (and ${issues.length - 4} more issues)` : "";
  throw new WorldFormatError(`Not a valid world document. ${details}${more}`);
}

/**
 * Loads a document's entities into an empty world.
 * Components that are unknown, from another version or with invalid data are not discarded:
 * they are kept as orphans and written back on save.
 */
export function loadWorldDocument(doc: WorldDocument, world: World): LoadReport {
  const report: LoadReport = { entities: 0, components: 0, migrated: [], orphaned: [] };
  for (const entry of doc.entities) {
    const entity = world.create({ id: entry.id });
    report.entities++;
    for (const [name, { v, data }] of Object.entries(entry.components)) {
      const type = world.registry.get(name);
      let reason: string | null = null;
      if (!type) reason = "Unknown component (is a plugin missing?)";
      else {
        try {
          const current = v === type.version ? data : migrateComponentData(type, v, data);
          world.add(entity, type, current as never);
          report.components++;
          if (v !== type.version)
            report.migrated.push({ entity, component: name, from: v, to: type.version });
        } catch (err) {
          reason = err instanceof MigrationError ? err.message : `Invalid data: ${(err as Error).message}`;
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

/** Serializes the world (without transient entities). Orphans are kept intact. */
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
