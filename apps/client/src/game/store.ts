import { IndexedDBBackend, MemoryBackend, WorldStore, type KeyValueBackend } from "@universe/engine/storage";
import { WorldLibrary } from "../library/library";

export interface LocalStore {
  store: WorldStore;
  library: WorldLibrary;
  /** false si IndexedDB no está disponible: lo guardado se pierde al cerrar. */
  persistent: boolean;
}

let cached: LocalStore | null = null;

/**
 * Almacén local de mundos del jugador (IndexedDB del navegador). Usa la entrada ligera del motor,
 * así que el menú puede listar mundos sin descargar Babylon.
 */
export function getLocalStore(): LocalStore {
  if (cached) return cached;
  let backend: KeyValueBackend;
  let persistent = true;
  try {
    backend = new IndexedDBBackend("universe-worlds");
  } catch {
    backend = new MemoryBackend();
    persistent = false;
  }
  const store = new WorldStore(backend);
  cached = { store, library: new WorldLibrary(store, backend), persistent };
  return cached;
}
