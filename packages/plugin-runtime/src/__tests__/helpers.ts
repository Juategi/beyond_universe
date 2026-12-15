import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  createCoreRegistry,
  createHeadlessRenderer,
  createRuntime,
  type HavokModule,
  type Runtime,
} from "@universe/engine";
import { loadHavokForNode } from "@universe/engine/node";
import { pluginManifestSchema, type PluginManifest } from "@universe/plugin-sdk";
import { build } from "esbuild";
import { PluginHost, type PluginHostOptions, type SandboxEndpoint } from "../host.js";
import { createNodeSandbox } from "../node.js";
import type { PluginSource } from "../resolve.js";

let guest: Promise<string> | undefined;

/** El guest empaquetado como script CommonJS para `worker_threads`. */
export function guestScript(): Promise<string> {
  guest ??= build({
    entryPoints: [fileURLToPath(new URL("../guest-node.ts", import.meta.url))],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    write: false,
    logLevel: "silent",
  }).then((r) => r.outputFiles[0]!.text);
  return guest;
}

let havok: Promise<HavokModule> | undefined;
export const getHavok = () => (havok ??= loadHavokForNode());

export function manifest(
  id: string,
  extra: Partial<Record<keyof PluginManifest, unknown>> = {},
): PluginManifest {
  return pluginManifestSchema.parse({
    id,
    version: "1.0.0",
    kind: "system",
    engine: "^0.1.0",
    entry: "dist/index.js",
    ...extra,
  });
}

/** Código CommonJS de un plugin de prueba: `body` es el objeto que se pasa a definePlugin. */
export function pluginCode(body: string): string {
  return `const { definePlugin, component, z } = require("@universe/plugin-sdk");\nmodule.exports.default = definePlugin(${body});\n`;
}

export function source(
  id: string,
  body: string,
  extra: Partial<Record<keyof PluginManifest, unknown>> = {},
): PluginSource {
  return { manifest: manifest(id, extra), code: pluginCode(body) };
}

export function jumpPadsSource(): PluginSource & { integrity: string } {
  return bundledSource("@universe/plugin-jump-pads");
}

/** Plugin construido (`dist/`) de un paquete del monorepo, como lo carga el cliente. */
export function bundledSource(pkg: string): PluginSource & { integrity: string } {
  const require = createRequire(import.meta.url);
  const read = (p: string) => readFileSync(require.resolve(`${pkg}/${p}`), "utf8");
  return {
    manifest: pluginManifestSchema.parse(JSON.parse(read("plugin.json"))),
    code: read("dist/index.js"),
    integrity: (JSON.parse(read("dist/meta.json")) as { integrity: string }).integrity,
  };
}

export async function nodeHost(options: Partial<PluginHostOptions> = {}): Promise<PluginHost> {
  const script = await guestScript();
  return new PluginHost({ createSandbox: (m) => createNodeSandbox(script, m), ...options });
}

export const entity = (id: number, components: Record<string, unknown>) => ({
  id,
  components: Object.fromEntries(Object.entries(components).map(([k, data]) => [k, { v: 1, data }])),
});

/** Mundo mínimo: suelo, punto de aparición y las entidades extra que se pasen. */
export function testWorld(extra: ReturnType<typeof entity>[] = [], plugins: Record<string, string> = {}) {
  return {
    format: "universe.world",
    formatVersion: 1,
    id: "prueba",
    name: "Prueba",
    engine: "0.1.0",
    plugins,
    entities: [
      entity(1, {
        "core:Name": { value: "Suelo" },
        "core:Transform": { position: [0, -0.5, 0] },
        "core:Renderable": { shape: { kind: "box", size: [60, 1, 60] } },
        "core:PhysicsBody": { motion: "static", shape: "box", mass: 0 },
      }),
      entity(2, {
        "core:Name": { value: "Aparición" },
        "core:Transform": { position: [0, 1.2, 0] },
        "core:SpawnPoint": { tag: "default" },
      }),
      ...extra,
    ],
  };
}

/** Crea un runtime headless con los componentes de los plugins ya cargados en `host`. */
export async function bootRuntime(host: PluginHost, world: unknown): Promise<Runtime> {
  const registry = createCoreRegistry();
  host.registerComponents(registry);
  const runtime = createRuntime({
    renderer: createHeadlessRenderer(),
    havok: await getHavok(),
    world,
    registry,
  });
  host.attach(runtime);
  return runtime;
}

/** Avanza tick a tick esperando la respuesta de los plugins, como haría un servidor. */
export async function run(runtime: Runtime, host: PluginHost, ticks: number, each?: (i: number) => void) {
  for (let i = 0; i < ticks; i++) {
    runtime.step(1);
    await host.idle();
    each?.(i);
  }
}

/** Sandbox falso que responde lo que se le programe: simula un plugin hostil que se salta el SDK. */
export class FakeSandbox implements SandboxEndpoint {
  onMessage: (m: unknown) => void = () => {};
  terminated = false;
  constructor(
    private readonly respond: (message: { t: string; tick?: number }, sandbox: FakeSandbox) => unknown,
  ) {}
  post(message: { t: string; tick?: number }): void {
    const reply = this.respond(message, this);
    if (reply !== undefined) queueMicrotask(() => this.onMessage(reply));
  }
  listen(onMessage: (m: unknown) => void): void {
    this.onMessage = onMessage;
  }
  terminate(): void {
    this.terminated = true;
  }
}

export const READY = { t: "ready", components: [], prefabs: [], systems: [], logs: [] };
