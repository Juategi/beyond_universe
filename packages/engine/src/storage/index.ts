/**
 * Lightweight entry point `@universe/engine/storage`: world store and document format, without Babylon or Havok.
 * The client menu uses it to list and manage worlds without downloading the engine.
 */
export { IndexedDBBackend, MemoryBackend, type KeyValueBackend } from "./kv.js";
export {
  WorldStore,
  type WorldRevisionInfo,
  type WorldStoreOptions,
  type WorldSummary,
} from "./world-store.js";
export { parseWorldDocument, WorldFormatError, type WorldDocument } from "../world-format/document.js";
