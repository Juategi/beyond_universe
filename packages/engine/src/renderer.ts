import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine.js";
import { Engine } from "@babylonjs/core/Engines/engine.js";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine.js";
import { Scene } from "@babylonjs/core/scene.js";

export type RendererBackend = "webgpu" | "webgl" | "null";

export interface Renderer {
  engine: AbstractEngine;
  scene: Scene;
  backend: RendererBackend;
  dispose(): void;
}

function wrap(engine: AbstractEngine, backend: RendererBackend): Renderer {
  const scene = new Scene(engine);
  return {
    engine,
    scene,
    backend,
    dispose() {
      scene.dispose();
      engine.dispose();
    },
  };
}

/** Creates the client renderer: WebGPU if available, otherwise WebGL2. */
export async function createRenderer(
  canvas: HTMLCanvasElement,
  options: { preferWebGPU?: boolean } = {},
): Promise<Renderer> {
  if (options.preferWebGPU !== false && (await WebGPUEngine.IsSupportedAsync)) {
    const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true });
    await engine.initAsync();
    return wrap(engine, "webgpu");
  }
  const engine = new Engine(canvas, true, { adaptToDeviceRatio: true });
  return wrap(engine, "webgl");
}

/** GPU-less renderer for tests, CI and the dedicated server. */
export function createHeadlessRenderer(): Renderer {
  return wrap(new NullEngine(), "null");
}
