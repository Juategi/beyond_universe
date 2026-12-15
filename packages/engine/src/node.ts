/**
 * Utilidades solo para Node (tests, CI, servidor dedicado). No se importan desde el navegador.
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { loadHavok, type HavokModule } from "./physics/havok.js";

export async function loadHavokForNode(): Promise<HavokModule> {
  const require = createRequire(import.meta.url);
  const wasmBinary = await readFile(require.resolve("@babylonjs/havok/lib/esm/HavokPhysics.wasm"));
  return loadHavok({ wasmBinary });
}

export { FileBackend } from "./storage/file-backend.js";
