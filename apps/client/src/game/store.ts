import { IndexedDBBackend, MemoryBackend, WorldStore, type KeyValueBackend } from "@universe/engine/storage";
import { desktop, type LocalWorldStore } from "../desktop";
import { WorldLibrary } from "../library/library";

export interface LocalStore {
  store: LocalWorldStore;
  library: WorldLibrary;
  /** false si IndexedDB no está disponible: lo guardado se pierde al cerrar. */
  persistent: boolean;
}

let cached: LocalStore | null = null;

/**
 * Almacén local de mundos del jugador (archivos en escritorio o IndexedDB en web). Usa la entrada ligera del motor,
 * así que el menú puede listar mundos sin descargar Babylon.
 */
export function getLocalStore(): LocalStore {
  if (cached) return cached;
  const bridge = desktop;
  if (bridge) {
    const library = new WorldLibrary(bridge, {
      get: () => bridge.getMeta(),
      set: (_, value) => bridge.setMeta(value),
    });
    return (cached = { store: bridge, library, persistent: true });
  }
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
