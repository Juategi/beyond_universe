// Registra en Babylon la intersección del rayo del puntero con las mallas.
import "@babylonjs/core/Culling/ray.js";
import type { Gizmo } from "@babylonjs/core/Gizmos/gizmo.js";
import { GizmoManager } from "@babylonjs/core/Gizmos/gizmoManager.js";
import { PointerEventTypes, type PointerInfo } from "@babylonjs/core/Events/pointerEvents.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh.js";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder.js";
import type { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import type { Node } from "@babylonjs/core/node.js";
import type { Observer } from "@babylonjs/core/Misc/observable.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { Scene } from "@babylonjs/core/scene.js";
import { applyTransform, readTransform } from "../babylon/render-bridge.js";
import {
  Name,
  PhysicsBody,
  Renderable,
  SpawnPoint,
  Transform,
  type Shape,
  type Vec3,
} from "../components/core.js";
import type { ComponentData, ComponentInput, ComponentType, Entity } from "../ecs/component.js";
import type { Runtime } from "../runtime.js";
import { EditHistory, snapshotEntity, type EntityChange } from "./history.js";

export type PlaceableKind = "box" | "sphere" | "cylinder" | "capsule" | "spawn";
export type GizmoMode = "position" | "rotation" | "scale";

export interface EditorState {
  selected: Entity | null;
  gizmo: GizmoMode;
  canUndo: boolean;
  canRedo: boolean;
  /** Hay cambios desde el último guardado. */
  dirty: boolean;
  /** Se incrementa con cada cambio de estado (útil para refrescar la UI). */
  version: number;
}

const LABELS: Record<PlaceableKind, string> = {
  box: "Cubo",
  sphere: "Esfera",
  cylinder: "Cilindro",
  capsule: "Cápsula",
  spawn: "Punto de aparición",
};

const SHAPES: Record<Exclude<PlaceableKind, "spawn">, Shape> = {
  box: { kind: "box", size: [1, 1, 1] },
  sphere: { kind: "sphere", diameter: 1 },
  cylinder: { kind: "cylinder", height: 1, diameter: 1 },
  capsule: { kind: "capsule", height: 1.8, radius: 0.4 },
};

const PHYSICS_SHAPE = { box: "box", sphere: "sphere", cylinder: "cylinder", capsule: "capsule" } as const;

/**
 * Editor de mundos. Todas las modificaciones pasan por aquí para tener deshacer/rehacer
 * y para que el estado del ECS siga siendo la única fuente de verdad.
 */
export class Editor {
  readonly history = new EditHistory();
  #selected: Entity | null = null;
  #gizmoMode: GizmoMode = "position";
  #savedPosition = 0;
  #version = 0;
  #enabled = false;
  #listeners = new Set<(state: EditorState) => void>();
  #gizmos: GizmoManager | null = null;
  #wiredGizmos = new WeakSet<object>();
  #dragging: { entity: Entity; before: ReturnType<typeof snapshotEntity> } | null = null;
  #pointerObserver: Observer<PointerInfo> | null = null;
  #renderObserver: Observer<Scene> | null = null;
  #helpers = new Map<Entity, Mesh>();
  #helperMaterial: StandardMaterial | null = null;
  #unsubscribe: (() => void)[] = [];
  #counter = 0;

  constructor(
    private readonly runtime: Runtime,
    private readonly options: { canvas?: HTMLCanvasElement } = {},
  ) {
    const w = runtime.world;
    this.#unsubscribe.push(
      w.onAdded(SpawnPoint, (e) => this.#enabled && this.#ensureHelper(e)),
      w.onRemoved(SpawnPoint, (e) => this.#removeHelper(e)),
    );
  }

  // ---------- estado ----------

  get state(): EditorState {
    return {
      selected: this.#selected,
      gizmo: this.#gizmoMode,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      dirty: this.history.position !== this.#savedPosition,
      version: this.#version,
    };
  }

  subscribe(fn: (state: EditorState) => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  /** Marca el estado actual como guardado. */
  markSaved(): void {
    this.#savedPosition = this.history.position;
    this.#emit();
  }

  /** Marca el estado actual como no guardado (p. ej. tras cambiar los plugins del mundo). */
  markUnsaved(): void {
    this.#savedPosition = -1;
    this.#emit();
  }

  /** Una entidad es editable si existe y no es transitoria (los personajes de los jugadores no lo son). */
  isEditable(entity: Entity): boolean {
    return this.runtime.world.exists(entity) && !this.runtime.world.isTransient(entity);
  }

  // ---------- activación (solo afecta a la parte visual: gizmos, selección con ratón, ayudas) ----------

  enable(): void {
    if (this.#enabled) return;
    this.#enabled = true;
    const scene = this.runtime.scene;
    for (const e of this.runtime.world.query(SpawnPoint, Transform)) this.#ensureHelper(e);
    this.#renderObserver = scene.onBeforeRenderObservable.add(() => this.#syncHelpers());
    if (this.options.canvas) {
      this.#gizmos = new GizmoManager(scene);
      this.#gizmos.usePointerToAttachGizmos = false;
      this.#gizmos.clearGizmoOnEmptyPointerEvent = false;
      this.#applyGizmoMode();
      this.#pointerObserver = scene.onPointerObservable.add((info) => this.#onPointer(info));
    }
    this.#refreshAttachment();
  }

  disable(): void {
    if (!this.#enabled) return;
    this.#enabled = false;
    this.#highlight(this.#selected, false);
    if (this.#pointerObserver) this.runtime.scene.onPointerObservable.remove(this.#pointerObserver);
    if (this.#renderObserver) this.runtime.scene.onBeforeRenderObservable.remove(this.#renderObserver);
    this.#pointerObserver = this.#renderObserver = null;
    this.#gizmos?.dispose();
    this.#gizmos = null;
    for (const e of [...this.#helpers.keys()]) this.#removeHelper(e);
  }

  // ---------- selección ----------

  select(entity: Entity | null): void {
    if (entity !== null && !this.isEditable(entity)) entity = null;
    if (entity === this.#selected) return;
    this.#highlight(this.#selected, false);
    this.#selected = entity;
    this.#refreshAttachment();
    this.#emit();
  }

  setGizmo(mode: GizmoMode): void {
    this.#gizmoMode = mode;
    this.#applyGizmoMode();
    this.#refreshAttachment();
    this.#emit();
  }

  focusSelected(): void {
    if (this.#selected === null) return;
    const t = this.runtime.world.get(this.#selected, Transform);
    if (t) this.runtime.camera.focus(new Vector3(...t.position));
  }

  // ---------- operaciones ----------

  /** Coloca una primitiva (o un punto de aparición) donde mira la cámara. */
  place(kind: PlaceableKind, at?: Vec3): Entity {
    const w = this.runtime.world;
    const target = this.runtime.camera.camera.target;
    const e = w.create();
    const name = `${LABELS[kind]} ${++this.#counter}`;
    w.add(e, Name, { value: name });
    if (kind === "spawn") {
      w.add(e, Transform, { position: at ?? [target.x, 1.2, target.z] });
      w.add(e, SpawnPoint, { tag: "default" });
    } else {
      const shape = SHAPES[kind];
      const half = kind === "box" || kind === "cylinder" ? 0.5 : kind === "sphere" ? 0.5 : 0.9;
      w.add(e, Transform, { position: at ?? [target.x, half, target.z] });
      w.add(e, Renderable, { shape: structuredClone(shape), material: { color: "#c9d1e0" } });
      w.add(e, PhysicsBody, { motion: "static", shape: PHYSICS_SHAPE[kind], mass: 0 });
    }
    this.#commit([{ entity: e, before: null, after: snapshotEntity(w, e) }]);
    this.select(e);
    return e;
  }

  /**
   * Coloca un prefab: un conjunto de componentes por nombre (p. ej. los que declara un plugin).
   * Todos se validan; si alguno no es válido no se crea nada. La posición se toma de la cámara.
   */
  placePrefab(prefab: { label: string; components: Record<string, unknown> }, at?: Vec3): Entity {
    const w = this.runtime.world;
    const resolved = Object.entries(prefab.components).map(([name, data]) => {
      const type = w.registry.get(name);
      if (!type) throw new Error(`El prefab usa un componente desconocido: ${name}`);
      return { type, data: structuredClone(data) as Record<string, unknown> };
    });
    const target = this.runtime.camera.camera.target;
    const e = w.create();
    try {
      for (const { type, data } of resolved) {
        if (type === Transform) {
          const y = (data.position as Vec3 | undefined)?.[1] ?? 0.5;
          data.position = at ?? [target.x, y, target.z];
        }
        w.add(e, type, data as never);
      }
      if (!w.has(e, Name)) w.add(e, Name, { value: `${prefab.label} ${++this.#counter}`.slice(0, 64) });
      if (!w.has(e, Transform)) w.add(e, Transform, { position: at ?? [target.x, 0.5, target.z] });
    } catch (err) {
      w.destroy(e);
      throw err;
    }
    this.#commit([{ entity: e, before: null, after: snapshotEntity(w, e) }]);
    this.select(e);
    return e;
  }

  remove(entity: Entity | null = this.#selected): void {
    if (entity === null || !this.isEditable(entity)) return;
    const w = this.runtime.world;
    const before = snapshotEntity(w, entity);
    if (this.#selected === entity) this.select(null);
    w.destroy(entity);
    this.#commit([{ entity, before, after: null }]);
  }

  duplicate(entity: Entity | null = this.#selected): Entity | null {
    if (entity === null || !this.isEditable(entity)) return null;
    const w = this.runtime.world;
    const copy = w.create();
    for (const { name, data } of w.componentsOf(entity)) {
      const type = w.registry.get(name);
      if (!type) continue;
      const clone = structuredClone(data) as Record<string, unknown>;
      if (type === Transform) {
        const p = (clone as ComponentData<typeof Transform>).position;
        (clone as ComponentData<typeof Transform>).position = [p[0] + 1.5, p[1], p[2]];
      }
      if (type === Name)
        (clone as ComponentData<typeof Name>).value = `${(data as { value: string }).value} (copia)`.slice(
          0,
          64,
        );
      w.add(copy, type, clone as never);
    }
    this.#commit([{ entity: copy, before: null, after: snapshotEntity(w, copy) }]);
    this.select(copy);
    return copy;
  }

  /** Reemplaza un componente de una entidad (validado), con deshacer. */
  update<C extends ComponentType>(entity: Entity, type: C, data: ComponentInput<C>): void {
    if (!this.isEditable(entity)) return;
    const w = this.runtime.world;
    const before = snapshotEntity(w, entity);
    w.add(entity, type, data);
    this.#commit([{ entity, before, after: snapshotEntity(w, entity) }]);
    if (entity === this.#selected) this.#refreshAttachment();
  }

  /** Quita un componente de una entidad, con deshacer. */
  removeComponent(entity: Entity, type: ComponentType): void {
    if (!this.isEditable(entity) || !this.runtime.world.has(entity, type)) return;
    const w = this.runtime.world;
    const before = snapshotEntity(w, entity);
    w.remove(entity, type);
    this.#commit([{ entity, before, after: snapshotEntity(w, entity) }]);
    if (entity === this.#selected) this.#refreshAttachment();
  }

  undo(): void {
    const changes = this.history.undo(this.runtime.world);
    if (changes) this.#afterHistory();
  }

  redo(): void {
    const changes = this.history.redo(this.runtime.world);
    if (changes) this.#afterHistory();
  }

  dispose(): void {
    this.disable();
    this.#unsubscribe.forEach((fn) => fn());
    this.#helperMaterial?.dispose();
    this.#listeners.clear();
  }

  // ---------- internos ----------

  #commit(changes: EntityChange[]): void {
    this.history.push(changes);
    this.#emit();
  }

  #afterHistory(): void {
    if (this.#selected !== null && !this.runtime.world.exists(this.#selected)) this.#selected = null;
    this.#refreshAttachment();
    this.#emit();
  }

  #emit(): void {
    this.#version++;
    const state = this.state;
    for (const fn of this.#listeners) fn(state);
  }

  #nodeFor(entity: Entity): TransformNode | undefined {
    return this.runtime.bridge.getNode(entity) ?? this.#helpers.get(entity);
  }

  #refreshAttachment(): void {
    const node = this.#enabled && this.#selected !== null ? this.#nodeFor(this.#selected) : undefined;
    this.#gizmos?.attachToNode(node ?? null);
    this.#highlight(this.#selected, this.#enabled);
  }

  #highlight(entity: Entity | null, on: boolean): void {
    if (entity === null) return;
    const node = this.#nodeFor(entity);
    if (!node) return;
    const meshes = [node, ...node.getChildMeshes()].filter((n): n is AbstractMesh => "showBoundingBox" in n);
    for (const m of meshes) m.showBoundingBox = on;
  }

  #applyGizmoMode(): void {
    const g = this.#gizmos;
    if (!g) return;
    g.positionGizmoEnabled = this.#gizmoMode === "position";
    g.rotationGizmoEnabled = this.#gizmoMode === "rotation";
    g.scaleGizmoEnabled = this.#gizmoMode === "scale";
    for (const gizmo of [g.gizmos.positionGizmo, g.gizmos.rotationGizmo, g.gizmos.scaleGizmo]) {
      if (!gizmo || this.#wiredGizmos.has(gizmo)) continue;
      this.#wiredGizmos.add(gizmo);
      const draggable = gizmo as unknown as Gizmo & {
        onDragStartObservable: { add(fn: () => void): unknown };
        onDragEndObservable: { add(fn: () => void): unknown };
      };
      draggable.onDragStartObservable.add(() => this.#dragStart());
      draggable.onDragEndObservable.add(() => this.#dragEnd());
    }
  }

  #dragStart(): void {
    const e = this.#selected;
    if (e === null) return;
    this.#dragging = { entity: e, before: snapshotEntity(this.runtime.world, e) };
    this.runtime.bridge.lock(e);
  }

  #dragEnd(): void {
    const drag = this.#dragging;
    this.#dragging = null;
    if (!drag) return;
    const w = this.runtime.world;
    this.runtime.bridge.unlock(drag.entity);
    const node = this.#nodeFor(drag.entity);
    const current = w.get(drag.entity, Transform);
    if (!node || !current) return;
    const next = structuredClone(current);
    readTransform(node, next);
    // Las ayudas (punto de aparición) no rotan ni escalan la entidad.
    if (!this.runtime.bridge.getNode(drag.entity)) {
      next.rotation = current.rotation;
      next.scale = current.scale;
    }
    w.add(drag.entity, Transform, next);
    this.#commit([{ entity: drag.entity, before: drag.before, after: snapshotEntity(w, drag.entity) }]);
  }

  #onPointer(info: PointerInfo): void {
    if (info.type !== PointerEventTypes.POINTERTAP || this.#gizmos?.isHovered) return;
    if (info.event.button !== 0) return;
    let node: Node | null = info.pickInfo?.pickedMesh ?? null;
    while (node && typeof (node.metadata as { entity?: unknown } | null)?.entity !== "number")
      node = node.parent;
    const entity = node ? ((node.metadata as { entity: number }).entity as Entity) : null;
    this.select(entity !== null && this.isEditable(entity) ? entity : null);
  }

  #ensureHelper(entity: Entity): void {
    if (this.#helpers.has(entity)) return;
    const scene = this.runtime.scene;
    if (!this.#helperMaterial) {
      this.#helperMaterial = new StandardMaterial("editor:spawn", scene);
      this.#helperMaterial.emissiveColor = Color3.FromHexString("#7cf3d0");
      this.#helperMaterial.disableLighting = true;
      this.#helperMaterial.alpha = 0.7;
    }
    const mesh = CreateCylinder(
      `spawn-helper-${entity}`,
      { height: 1.6, diameterTop: 0, diameterBottom: 0.8, tessellation: 4 },
      scene,
    );
    mesh.material = this.#helperMaterial;
    mesh.metadata = { entity };
    this.#helpers.set(entity, mesh);
    const t = this.runtime.world.get(entity, Transform);
    if (t) applyTransform(mesh, { ...t, rotation: [0, 0, 0, 1], scale: [1, 1, 1] });
  }

  #removeHelper(entity: Entity): void {
    this.#helpers.get(entity)?.dispose();
    this.#helpers.delete(entity);
  }

  #syncHelpers(): void {
    for (const [entity, mesh] of this.#helpers) {
      if (this.#dragging?.entity === entity) continue;
      const t = this.runtime.world.get(entity, Transform);
      if (t) mesh.position.set(...t.position);
    }
  }
}
