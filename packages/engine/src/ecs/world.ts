import {
  ComponentRegistry,
  type ComponentData,
  type ComponentInput,
  type ComponentType,
  type Entity,
} from "./component.js";
import type { ResourceKey } from "./resource.js";

type Listener = (entity: Entity, data: unknown) => void;

/** Component the world cannot interpret (missing plugin, old version). It is kept as is. */
export interface OrphanComponent {
  version: number;
  data: unknown;
  reason: string;
}

export interface CreateEntityOptions {
  /** Specific id (when loading a world). If omitted, the next free one is assigned. */
  id?: Entity;
  /** Transient entities (e.g. player characters) are not saved with the world. */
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
 * ECS world: entities (numbers) with validated data components.
 * It knows nothing about Babylon; the engine systems translate its state into rendering and physics.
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

  // ---------- entities ----------

  create(options: CreateEntityOptions = {}): Entity {
    const id = options.id ?? this.#nextId;
    if (!Number.isInteger(id) || id < 1) throw new Error(`Invalid entity id: ${id}`);
    if (this.#entities.has(id)) throw new Error(`Entity ${id} already exists`);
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

  // ---------- components ----------

  /** Adds or replaces a component. The data is validated and completed with the default values. */
  add<C extends ComponentType>(entity: Entity, type: C, data: ComponentInput<C>): ComponentData<C> {
    this.#assertEntity(entity);
    this.registry.register(type);
    const result = type.schema.safeParse(data);
    if (!result.success) {
      throw new ComponentValidationError(
        type.name,
        entity,
        result.error.issues,
        `Invalid data for ${type.name} on entity ${entity}: ${result.error.message}`,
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

  /** Returns the component's (mutable) data. Core systems may modify it in place. */
  get<C extends ComponentType>(entity: Entity, type: C): ComponentData<C> | undefined {
    return this.#stores.get(type.name)?.get(entity) as ComponentData<C> | undefined;
  }

  require<C extends ComponentType>(entity: Entity, type: C): ComponentData<C> {
    const data = this.get(entity, type);
    if (data === undefined) throw new Error(`Entity ${entity} does not have ${type.name}`);
    return data;
  }

  has(entity: Entity, type: ComponentType): boolean {
    return this.#stores.get(type.name)?.has(entity) ?? false;
  }

  remove(entity: Entity, type: ComponentType): void {
    if (this.has(entity, type)) this.#removeByName(entity, type.name);
  }

  /** Entities that have all the given components, in ascending id order. */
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

  /** Components (name → data) of an entity, including orphans. */
  componentsOf(entity: Entity): { name: string; data: unknown }[] {
    const out: { name: string; data: unknown }[] = [];
    for (const [name, store] of this.#stores) {
      if (store.has(entity)) out.push({ name, data: store.get(entity) });
    }
    return out;
  }

  // ---------- orphans ----------

  addOrphan(entity: Entity, name: string, orphan: OrphanComponent): void {
    this.#assertEntity(entity);
    let map = this.#orphans.get(entity);
    if (!map) this.#orphans.set(entity, (map = new Map()));
    map.set(name, orphan);
  }

  orphansOf(entity: Entity): ReadonlyMap<string, OrphanComponent> {
    return this.#orphans.get(entity) ?? new Map();
  }

  // ---------- events ----------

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

  // ---------- resources ----------

  setResource<T>(key: ResourceKey<T>, value: T): void {
    this.#resources.set(key.name, value);
  }

  getResource<T>(key: ResourceKey<T>): T | undefined {
    return this.#resources.get(key.name) as T | undefined;
  }

  requireResource<T>(key: ResourceKey<T>): T {
    if (!this.#resources.has(key.name)) throw new Error(`Missing resource ${key.name}`);
    return this.#resources.get(key.name) as T;
  }

  // ---------- internals ----------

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
    if (!this.#entities.has(entity)) throw new Error(`Entity ${entity} does not exist`);
  }
}
