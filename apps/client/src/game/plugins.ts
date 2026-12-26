import raceManifest from "@universe/gamemode-checkpoint-race/plugin.json";
import raceMeta from "@universe/gamemode-checkpoint-race/dist/meta.json";
import raceCode from "@universe/gamemode-checkpoint-race/dist/index.js?raw";
import jumpPadsManifest from "@universe/plugin-jump-pads/plugin.json";
import jumpPadsMeta from "@universe/plugin-jump-pads/dist/meta.json";
import jumpPadsCode from "@universe/plugin-jump-pads/dist/index.js?raw";
import { workerSandbox, type PluginSource, type SandboxFactory } from "@universe/plugin-runtime";
import { pluginManifestSchema } from "@universe/plugin-sdk";

export interface CatalogEntry extends PluginSource {
  description: string;
}

/**
 * Plugins oficiales incluidos en el cliente. Cada uno lleva su huella de integridad (generada por
 * `universe-plugin build`): el host no ejecuta código que no coincida.
 */
export const PLUGIN_CATALOG: CatalogEntry[] = [
  {
    manifest: pluginManifestSchema.parse(jumpPadsManifest),
    code: jumpPadsCode,
    integrity: jumpPadsMeta.integrity,
    description: "Plataformas que lanzan hacia arriba a jugadores y objetos.",
  },
  {
    manifest: pluginManifestSchema.parse(raceManifest),
    code: raceCode,
    integrity: raceMeta.integrity,
    description: "Carrera por anillos de control con cuenta atrás y cronómetro.",
  },
];

// Los paquetes añadidos por propuestas pasan por el mismo host y la misma comprobación de integridad.
const manifests = import.meta.glob(
  ["../../../../plugins/*/plugin.json", "../../../../gamemodes/*/plugin.json"],
  { eager: true, import: "default" },
);
const bundles = import.meta.glob<string>(
  ["../../../../plugins/*/dist/index.js", "../../../../gamemodes/*/dist/index.js"],
  { query: "?raw", eager: true, import: "default" },
);
const metadata = import.meta.glob<{ integrity: string }>(
  ["../../../../plugins/*/dist/meta.json", "../../../../gamemodes/*/dist/meta.json"],
  { eager: true, import: "default" },
);
for (const [path, data] of Object.entries(manifests)) {
  const manifest = pluginManifestSchema.parse(data);
  if (PLUGIN_CATALOG.some((c) => c.manifest.id === manifest.id)) continue;
  const base = path.slice(0, -"plugin.json".length);
  const code = bundles[base + "dist/index.js"],
    meta = metadata[base + "dist/meta.json"];
  if (code && meta)
    PLUGIN_CATALOG.push({
      manifest,
      code,
      integrity: meta.integrity,
      description: "Contribución de la comunidad.",
    });
}

/** Un Web Worker por plugin. */
export const createBrowserSandbox: SandboxFactory = (manifest) =>
  workerSandbox(
    new Worker(new URL("./plugin-guest.ts", import.meta.url), {
      type: "module",
      name: `plugin:${manifest.id}`,
    }),
  );
