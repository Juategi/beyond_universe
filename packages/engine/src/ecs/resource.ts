/** Typed key for global world resources (input, time, configuration...). */
export interface ResourceKey<T> {
  readonly name: string;
  /** Type brand; it does not exist at runtime. */
  readonly __type?: T;
}

export function defineResource<T>(name: string): ResourceKey<T> {
  return Object.freeze({ name }) as ResourceKey<T>;
}
