import { z } from "zod";
import { CAPABILITY_IDS } from "./capabilities.js";

/** Namespaced component name (same as in the engine). */
export const COMPONENT_NAME_RE = /^[a-z][a-z0-9-]*:[A-Z][A-Za-z0-9]*$/;

const semver = z.string().regex(/^\d+\.\d+\.\d+(?:[-+].*)?$/, "Must be a semver version");

export const pluginKindSchema = z.enum(["content", "system", "gamemode"]);
export type PluginKind = z.infer<typeof pluginKindSchema>;

/** Plugin manifest (`plugin.json`). */
export const pluginManifestSchema = z
  .object({
    id: z
      .string()
      .regex(
        /^[a-z][a-z0-9-]{1,47}$/,
        "Only lowercase letters, numbers and hyphens; must start with a letter (2-48 characters)",
      ),
    version: semver,
    kind: pluginKindSchema,
    /** Range of compatible engine versions, e.g. "^0.1.0". */
    engine: z.string().min(1),
    entry: z.string().regex(/^[\w./-]+\.js$/, "Must point to a relative .js file"),
    runsOn: z
      .array(z.enum(["client", "server"]))
      .min(1)
      .default(["client", "server"]),
    permissions: z.array(z.enum(CAPABILITY_IDS)).default([]),
    limits: z
      .object({
        tickBudgetMs: z.number().positive().max(8).default(2),
        /** Entities the plugin can create (0: none). */
        maxEntities: z.number().int().nonnegative().max(10_000).default(500),
        memoryMb: z.number().int().positive().max(256).default(32),
      })
      .default({ tickBudgetMs: 2, maxEntities: 500, memoryMb: 32 }),
    /** Components the plugin defines, always in its own namespace: `<id>:Name`. */
    components: z
      .array(z.string().regex(COMPONENT_NAME_RE, "Expected format: namespace:PascalCaseName"))
      .default([]),
    dependencies: z.record(z.string(), z.string()).default({}),
  })
  .superRefine((m, ctx) => {
    m.components.forEach((name, i) => {
      if (!name.startsWith(`${m.id}:`))
        ctx.addIssue({
          code: "custom",
          path: ["components", i],
          message: `A plugin can only define components in its own namespace (${m.id}:…)`,
        });
    });
  });

export type PluginManifest = z.infer<typeof pluginManifestSchema>;
