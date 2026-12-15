import { z } from "zod";
import { CAPABILITY_IDS } from "./capabilities.js";

const semver = z.string().regex(/^\d+\.\d+\.\d+(?:[-+].*)?$/, "Debe ser una versión semver");

export const pluginKindSchema = z.enum(["content", "system", "gamemode"]);
export type PluginKind = z.infer<typeof pluginKindSchema>;

/** Manifiesto de un plugin (`plugin.json`). */
export const pluginManifestSchema = z.object({
  id: z
    .string()
    .regex(
      /^[a-z][a-z0-9-]{1,47}$/,
      "Solo minúsculas, números y guiones; empieza por letra (2-48 caracteres)",
    ),
  version: semver,
  kind: pluginKindSchema,
  /** Rango de versiones del motor compatibles, p. ej. "^0.1.0". */
  engine: z.string().min(1),
  entry: z.string().regex(/^[\w./-]+\.js$/, "Debe apuntar a un archivo .js relativo"),
  runsOn: z
    .array(z.enum(["client", "server"]))
    .min(1)
    .default(["client", "server"]),
  permissions: z.array(z.enum(CAPABILITY_IDS)).default([]),
  limits: z
    .object({
      tickBudgetMs: z.number().positive().max(8).default(2),
      maxEntities: z.number().int().positive().max(10_000).default(500),
      memoryMb: z.number().int().positive().max(256).default(32),
    })
    .default({ tickBudgetMs: 2, maxEntities: 500, memoryMb: 32 }),
  components: z.array(z.string()).default([]),
  dependencies: z.record(z.string(), z.string()).default({}),
});

export type PluginManifest = z.infer<typeof pluginManifestSchema>;
