/**
 * Entrada ligera `@universe/engine/storage`: almacén de mundos y formato de documento, sin Babylon ni Havok.
 * La usa el menú del cliente para listar y gestionar mundos sin descargar el motor.
 */
export { IndexedDBBackend, MemoryBackend, type KeyValueBackend } from "./kv.js";
export {
  WorldStore,
  type WorldRevisionInfo,
  type WorldStoreOptions,
  type WorldSummary,
} from "./world-store.js";
export { parseWorldDocument, WorldFormatError, type WorldDocument } from "../world-format/document.js";
