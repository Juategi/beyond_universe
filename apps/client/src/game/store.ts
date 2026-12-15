import { IndexedDBBackend, MemoryBackend, WorldStore } from "@universe/engine";

export interface LocalStore {
  store: WorldStore;
  /** false si IndexedDB no está disponible: lo guardado se pierde al cerrar. */
  persistent: boolean;
}

let cached: LocalStore | null = null;

/** Almacén local de mundos del jugador (IndexedDB del navegador). */
export function getLocalStore(): LocalStore {
  if (cached) return cached;
  try {
    cached = { store: new WorldStore(new IndexedDBBackend("universe-worlds")), persistent: true };
  } catch {
    cached = { store: new WorldStore(new MemoryBackend()), persistent: false };
  }
  return cached;
}
