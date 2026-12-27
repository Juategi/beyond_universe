/**
 * `worker_threads` sandbox for Node (tests, CI and tools). It isolates hangs and infinite loops and
 * limits memory, but it is NOT a security barrier against hostile code: in Node the plugin could reach
 * system APIs. The dedicated server uses `isolated-vm` (ADR 0012).
 */
import { Worker } from "node:worker_threads";
import type { PluginManifest } from "@universe/plugin-sdk";
import type { SandboxEndpoint } from "./host.js";

/** `guestScript`: the guest bundled as a CommonJS script (see `startNodeGuest`). */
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
      worker.on("exit", (code) => code !== 0 && onError(`the worker exited with code ${code}`));
    },
    terminate: () => void worker.terminate(),
  };
}
