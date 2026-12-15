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

/** Un Web Worker por plugin. */
export const createBrowserSandbox: SandboxFactory = (manifest) =>
  workerSandbox(
    new Worker(new URL("./plugin-guest.ts", import.meta.url), {
      type: "module",
      name: `plugin:${manifest.id}`,
    }),
  );
