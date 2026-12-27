import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createRuntime,
  createCoreRegistry,
  createHeadlessRenderer,
  ENGINE_VERSION,
  parseWorldDocument,
  type WorldDocument,
} from "@universe/engine";
import type { loadHavokForNode } from "@universe/engine/node";
import { PluginHost, computeIntegrity, satisfiesEngine } from "@universe/plugin-runtime";
import { pluginManifestSchema } from "@universe/plugin-sdk";
import type { ServerConfig } from "@universe/protocol";
import { createIsolate } from "./sandbox.js";
import { z } from "zod";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, "utf8"));
export async function seed(cfg: ServerConfig) {
  const doc = parseWorldDocument(await json(join(root, "worlds", cfg.world + ".world.json")));
  if (doc.id !== cfg.world) throw new Error("Incorrect world id.");
  return doc;
}

export async function catalog(cfg: ServerConfig, doc: WorldDocument, dir?: string) {
  const plugins = Object.keys(cfg.plugins).length ? cfg.plugins : doc.plugins;
  const official = new Set<string>();
  const sources = [];
  for (const [id, version] of Object.entries(plugins)) {
    if (!/^[a-z][a-z0-9-]{1,47}$/.test(id)) throw new Error("Incorrect plugin identifier.");
    let base = join(root, id === cfg.gameMode ? "gamemodes" : "plugins", id);
    let raw;
    try {
      raw = await json(join(base, "plugin.json"));
      official.add(id);
    } catch (e) {
      if (!dir || !cfg.allowUnofficialPlugins || (e as NodeJS.ErrnoException).code !== "ENOENT")
        throw new Error("Plugin not installed or not allowed: " + id, { cause: e });
      base = join(dir, "plugins", id);
      raw = await json(join(base, "plugin.json"));
    }
    const manifest = pluginManifestSchema.parse(raw);
    if (
      manifest.id !== id ||
      manifest.version !== version ||
      !manifest.runsOn.includes("server") ||
      !satisfiesEngine(manifest.engine, ENGINE_VERSION) ||
      (manifest.kind === "gamemode") !== (cfg.gameMode === id) ||
      Object.entries(manifest.dependencies).some(
        ([dep, range]) => !plugins[dep] || !satisfiesEngine(range, plugins[dep]),
      )
    )
      throw new Error("Incompatible lockfile: " + id);
    const code = await readFile(join(base, "dist", "index.js"), "utf8");
    const { integrity } = z
      .object({ integrity: z.string() })
      .parse(await json(join(base, "dist", "meta.json")));
    if ((await computeIntegrity(code)) !== integrity) throw new Error("Invalid integrity hash: " + id);
    sources.push({ manifest, code, integrity });
  }
  if (cfg.gameMode !== "free" && !Object.hasOwn(plugins, cfg.gameMode))
    throw new Error("The Game Mode is missing from the lockfile.");
  return {
    plugins,
    official,
    sources,
    lock: sources.map(({ manifest: m, integrity }) => ({
      id: m.id,
      version: m.version,
      permissions: m.permissions,
      integrity,
    })),
  };
}

export async function simulation(
  cfg: ServerConfig,
  doc: WorldDocument,
  content: Awaited<ReturnType<typeof catalog>>,
  havok: ReturnType<typeof loadHavokForNode>,
  onBroadcast: (plugin: string, message: string) => void,
) {
  const host = new PluginHost({
    createSandbox: createIsolate,
    onBroadcast,
    ...(cfg.gameMode === "free" ? {} : { gameMode: { id: cfg.gameMode, rules: doc.rules } }),
  });
  const renderer = createHeadlessRenderer();
  try {
    await host.load(content.sources);
    for (const p of host.plugins())
      if (p.status !== "active" || p.permissions.denied.length)
        throw new Error(p.id + ": " + (p.reason ?? "invalid permissions"));
    const registry = createCoreRegistry();
    host.registerComponents(registry);
    const runtime = createRuntime({
      renderer,
      havok: await havok,
      world: { ...doc, gameMode: cfg.gameMode, plugins: content.plugins },
      registry,
      assets: { allowModels: false },
    });
    host.attach(runtime);
    return {
      runtime,
      host,
      dispose() {
        host.dispose();
        runtime.dispose();
        renderer.dispose();
      },
    };
  } catch (error) {
    host.dispose();
    renderer.dispose();
    throw error;
  }
}
