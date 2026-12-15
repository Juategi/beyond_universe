import {
  ComponentRegistry,
  type ComponentData,
  type ComponentInput,
  type ComponentType,
  type Entity,
} from "./component.js";
import type { ResourceKey } from "./resource.js";

type Listener = (entity: Entity, data: unknown) => void;

/** Componente que el mundo no sabe interpretar (plugin ausente, versión antigua). Se conserva tal cual. */
export interface OrphanComponent {
  version: number;
  data: unknown;
  reason: string;
}

export interface CreateEntityOptions {
  /** Id concreto (al cargar un mundo). Si se omite se asigna el siguiente libre. */
  id?: Entity;
  /** Las entidades transitorias (p. ej. personajes de jugadores) no se guardan con el mundo. */
  transient?: boolean;
}

export class ComponentValidationError extends Error {
  constructor(
    readonly component: string,
    readonly entity: Entity,
    readonly issues: unknown,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Mundo ECS: entidades (números) con componentes de datos validados.
 * No sabe nada de Babylon; los sistemas del motor traducen su estado a render y física.
 */
export class World {
  readonly registry: ComponentRegistry;
  readonly #entities = new Set<Entity>();
  readonly #transient = new Set<Entity>();
  readonly #stores = new Map<string, Map<Entity, unknown>>();
  readonly #orphans = new Map<Entity, Map<string, OrphanComponent>>();
  readonly #added = new Map<string, Set<Listener>>();
  readonly #removed = new Map<string, Set<Listener>>();
  readonly #resources = new Map<string, unknown>();
  #nextId: Entity = 1;

  constructor(registry: ComponentRegistry = new ComponentRegistry()) {
    this.registry = registry;
  }

  // ---------- entidades ----------

  create(options: CreateEntityOptions = {}): Entity {
    const id = options.id ?? this.#nextId;
    if (!Number.isInteger(id) || id < 1) throw new Error(`Id de entidad no válido: ${id}`);
    if (this.#entities.has(id)) throw new Error(`La entidad ${id} ya existe`);
    this.#entities.add(id);
    if (options.transient) this.#transient.add(id);
    this.#nextId = Math.max(this.#nextId, id + 1);
    return id;
  }

  destroy(entity: Entity): void {
    if (!this.#entities.has(entity)) return;
    for (const [name, store] of this.#stores) {
      if (store.has(entity)) this.#removeByName(entity, name);
    }
    this.#entities.delete(entity);
    this.#transient.delete(entity);
    this.#orphans.delete(entity);
  }

  exists(entity: Entity): boolean {
    return this.#entities.has(entity);
  }

  isTransient(entity: Entity): boolean {
    return this.#transient.has(entity);
  }

  entities(): Entity[] {
    return [...this.#entities].sort((a, b) => a - b);
  }

  get entityCount(): number {
    return this.#entities.size;
  }

  // ---------- componentes ----------

  /** Añade o reemplaza un componente. Los datos se validan y se completan con los valores por defecto. */
  add<C extends ComponentType>(entity: Entity, type: C, data: ComponentInput<C>): ComponentData<C> {
    this.#assertEntity(entity);
    this.registry.register(type);
    const result = type.schema.safeParse(data);
    if (!result.success) {
      throw new ComponentValidationError(
        type.name,
        entity,
        result.error.issues,
        `Datos no válidos para ${type.name} en la entidad ${entity}: ${result.error.message}`,
      );
    }
    const store = this.#store(type.name);
    const replacing = store.has(entity);
    if (replacing) this.#removeByName(entity, type.name);
    store.set(entity, result.data);
    this.#orphans.get(entity)?.delete(type.name);
    this.#added.get(type.name)?.forEach((fn) => fn(entity, result.data));
    return result.data as ComponentData<C>;
  }

  /** Devuelve los datos (mutables) del componente. Los sistemas del núcleo pueden modificarlos in situ. */
  get<C extends ComponentType>(entity: Entity, type: C): ComponentData<C> | undefined {
    return this.#stores.get(type.name)?.get(entity) as ComponentData<C> | undefined;
  }

  require<C extends ComponentType>(entity: Entity, type: C): ComponentData<C> {
    const data = this.get(entity, type);
    if (data === undefined) throw new Error(`La entidad ${entity} no tiene ${type.name}`);
    return data;
  }

  has(entity: Entity, type: ComponentType): boolean {
    return this.#stores.get(type.name)?.has(entity) ?? false;
  }

  remove(entity: Entity, type: ComponentType): void {
    if (this.has(entity, type)) this.#removeByName(entity, type.name);
  }

  /** Entidades que tienen todos los componentes indicados, en orden ascendente de id. */
  query(...types: ComponentType[]): Entity[] {
    if (types.length === 0) return this.entities();
    const stores = types.map((t) => this.#stores.get(t.name));
    if (stores.some((s) => !s || s.size === 0)) return [];
    const sorted = (stores as Map<Entity, unknown>[]).sort((a, b) => a.size - b.size);
    const [smallest, ...rest] = sorted as [Map<Entity, unknown>, ...Map<Entity, unknown>[]];
    const result: Entity[] = [];
    for (const entity of smallest.keys()) {
      if (rest.every((s) => s.has(entity))) result.push(entity);
    }
    return result.sort((a, b) => a - b);
  }

  /** Componentes (nombre → datos) de una entidad, incluidos los huérfanos. */
  componentsOf(entity: Entity): { name: string; data: unknown }[] {
    const out: { name: string; data: unknown }[] = [];
    for (const [name, store] of this.#stores) {
      if (store.has(entity)) out.push({ name, data: store.get(entity) });
    }
    return out;
  }

  // ---------- huérfanos ----------

  addOrphan(entity: Entity, name: string, orphan: OrphanComponent): void {
    this.#assertEntity(entity);
    let map = this.#orphans.get(entity);
    if (!map) this.#orphans.set(entity, (map = new Map()));
    map.set(name, orphan);
  }

  orphansOf(entity: Entity): ReadonlyMap<string, OrphanComponent> {
    return this.#orphans.get(entity) ?? new Map();
  }

  // ---------- eventos ----------

  onAdded<C extends ComponentType>(
    type: C,
    fn: (entity: Entity, data: ComponentData<C>) => void,
  ): () => void {
    return this.#listen(this.#added, type.name, fn as Listener);
  }

  onRemoved<C extends ComponentType>(
    type: C,
    fn: (entity: Entity, data: ComponentData<C>) => void,
  ): () => void {
    return this.#listen(this.#removed, type.name, fn as Listener);
  }

  // ---------- recursos ----------

  setResource<T>(key: ResourceKey<T>, value: T): void {
    this.#resources.set(key.name, value);
  }

  getResource<T>(key: ResourceKey<T>): T | undefined {
    return this.#resources.get(key.name) as T | undefined;
  }

  requireResource<T>(key: ResourceKey<T>): T {
    if (!this.#resources.has(key.name)) throw new Error(`Falta el recurso ${key.name}`);
    return this.#resources.get(key.name) as T;
  }

  // ---------- internos ----------

  #store(name: string): Map<Entity, unknown> {
    let store = this.#stores.get(name);
    if (!store) this.#stores.set(name, (store = new Map()));
    return store;
  }

  #removeByName(entity: Entity, name: string): void {
    const store = this.#stores.get(name);
    if (!store?.has(entity)) return;
    const data = store.get(entity);
    store.delete(entity);
    this.#removed.get(name)?.forEach((fn) => fn(entity, data));
  }

  #listen(map: Map<string, Set<Listener>>, name: string, fn: Listener): () => void {
    let set = map.get(name);
    if (!set) map.set(name, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }

  #assertEntity(entity: Entity): void {
    if (!this.#entities.has(entity)) throw new Error(`La entidad ${entity} no existe`);
  }
}
