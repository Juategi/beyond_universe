import { IndexedDBBackend, MemoryBackend, WorldStore, type KeyValueBackend } from "@universe/engine/storage";
import { desktop, type LocalWorldStore } from "../desktop";
import { WorldLibrary } from "../library/library";

export interface LocalStore {
  store: LocalWorldStore;
  library: WorldLibrary;
  /** false if IndexedDB is unavailable: saved data is lost on close. */
  persistent: boolean;
}

let cached: LocalStore | null = null;

/**
 * The player's local world store (files on desktop or IndexedDB on the web). It uses the engine's light
 * entry point, so the menu can list worlds without downloading Babylon.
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
