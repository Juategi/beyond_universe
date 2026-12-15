/**
 * Sandbox con `worker_threads` para Node (tests, CI y herramientas). Aísla bloqueos y bucles infinitos
 * y limita la memoria, pero NO es una barrera de seguridad frente a código hostil: en Node el plugin
 * podría alcanzar APIs del sistema. El servidor dedicado usará `isolated-vm` (Fase 9).
 */
import { Worker } from "node:worker_threads";
import type { PluginManifest } from "@universe/plugin-sdk";
import type { SandboxEndpoint } from "./host.js";

/** `guestScript`: el guest empaquetado como script CommonJS (ver `startNodeGuest`). */
export function createNodeSandbox(guestScript: string, manifest: PluginManifest): SandboxEndpoint {
  const worker = new Worker(guestScript, {
    eval: true,
    resourceLimits: { maxOldGenerationSizeMb: manifest.limits.memoryMb, maxYoungGenerationSizeMb: 8 },
  });
  worker.unref();
  return {
    post: (message) => worker.postMessage(message),
    listen(onMessage, onError) {
      worker.on("message", onMessage);
      worker.on("error", (err) => onError(err.message));
      worker.on("exit", (code) => code !== 0 && onError(`el worker terminó con código ${code}`));
    },
    terminate: () => void worker.terminate(),
  };
}
