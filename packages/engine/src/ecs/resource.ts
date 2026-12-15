/** Clave tipada para recursos globales del mundo (entrada, tiempo, configuración...). */
export interface ResourceKey<T> {
  readonly name: string;
  /** Marca de tipo; no existe en tiempo de ejecución. */
  readonly __type?: T;
}

export function defineResource<T>(name: string): ResourceKey<T> {
  return Object.freeze({ name }) as ResourceKey<T>;
}
