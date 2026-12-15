import type { Entity } from "../ecs/component.js";
import type { OrphanComponent, World } from "../ecs/world.js";

/** Estado completo de una entidad (o `null` si no existe), suficiente para restaurarla. */
export type EntitySnapshot = {
  components: Record<string, unknown>;
  orphans: [string, OrphanComponent][];
} | null;

export interface EntityChange {
  entity: Entity;
  before: EntitySnapshot;
  after: EntitySnapshot;
}

export function snapshotEntity(world: World, entity: Entity): EntitySnapshot {
  if (!world.exists(entity)) return null;
  const components: Record<string, unknown> = {};
  for (const { name, data } of world.componentsOf(entity)) components[name] = structuredClone(data);
  return { components, orphans: structuredClone([...world.orphansOf(entity)]) };
}

/** Deja la entidad exactamente como en la instantánea (creándola o destruyéndola si hace falta). */
export function applySnapshot(world: World, entity: Entity, snapshot: EntitySnapshot): void {
  if (snapshot === null) {
    world.destroy(entity);
    return;
  }
  if (!world.exists(entity)) world.create({ id: entity });
  for (const { name } of world.componentsOf(entity)) {
    if (!(name in snapshot.components)) {
      const type = world.registry.get(name);
      if (type) world.remove(entity, type);
    }
  }
  for (const [name, data] of Object.entries(snapshot.components)) {
    const type = world.registry.get(name);
    if (type) world.add(entity, type, structuredClone(data) as never);
  }
  for (const [name, orphan] of snapshot.orphans) world.addOrphan(entity, name, structuredClone(orphan));
}

/** Pila de deshacer/rehacer. Cada entrada agrupa los cambios de una acción del usuario. */
export class EditHistory {
  #undo: EntityChange[][] = [];
  #redo: EntityChange[][] = [];
  /** Contador que cambia con cada acción, deshacer o rehacer (para saber si hay cambios sin guardar). */
  #position = 0;
  #nextId = 1;
  #stackIds: number[] = [];
  #redoIds: number[] = [];

  constructor(private readonly limit = 200) {}

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }
  get canRedo(): boolean {
    return this.#redo.length > 0;
  }
  /** Identifica el estado actual: dos estados con el mismo valor tienen el mismo contenido. */
  get position(): number {
    return this.#position;
  }

  push(changes: EntityChange[]): void {
    if (changes.length === 0) return;
    this.#undo.push(changes);
    this.#stackIds.push(this.#nextId++);
    this.#redo = [];
    this.#redoIds = [];
    if (this.#undo.length > this.limit) {
      this.#undo.shift();
      this.#stackIds.shift();
    }
    this.#position = this.#stackIds.at(-1)!;
  }

  undo(world: World): EntityChange[] | null {
    const changes = this.#undo.pop();
    if (!changes) return null;
    this.#redo.push(changes);
    this.#redoIds.push(this.#stackIds.pop()!);
    for (const c of [...changes].reverse()) applySnapshot(world, c.entity, c.before);
    this.#position = this.#stackIds.at(-1) ?? 0;
    return changes;
  }

  redo(world: World): EntityChange[] | null {
    const changes = this.#redo.pop();
    if (!changes) return null;
    this.#undo.push(changes);
    this.#stackIds.push(this.#redoIds.pop()!);
    for (const c of changes) applySnapshot(world, c.entity, c.after);
    this.#position = this.#stackIds.at(-1)!;
    return changes;
  }

  clear(): void {
    this.#undo = [];
    this.#redo = [];
    this.#stackIds = [];
    this.#redoIds = [];
    this.#position = 0;
  }
}
