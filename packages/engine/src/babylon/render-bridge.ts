import type { InstantiatedEntries } from "@babylonjs/core/assetContainer.js";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator.js";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh.js";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder.js";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder.js";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder.js";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder.js";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { Vector4, Quaternion } from "@babylonjs/core/Maths/math.vector.js";
import type { Scene } from "@babylonjs/core/scene.js";
import { Renderable, Transform, type Shape } from "../components/core.js";
import type { ComponentData, Entity } from "../ecs/component.js";
import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";
import type { AssetLoader } from "./assets.js";
import { MaterialCache } from "./materials.js";

interface NodeEntry {
  node: TransformNode;
  /** false mientras un modelo se está cargando. */
  ready: boolean;
  model?: Promise<InstantiatedEntries | undefined>;
}

/**
 * Traduce entidades con `Renderable` a nodos de Babylon y mantiene sus transformaciones sincronizadas.
 * Es el único sitio donde el estado del ECS se convierte en objetos de escena.
 */
export class RenderBridge implements System {
  readonly name = "core:render-sync";
  readonly phase = "frame" as const;
  readonly order = SystemOrder.render;

  readonly #nodes = new Map<Entity, NodeEntry>();
  /** Entidades cuyo nodo mueve otra cosa (p. ej. un gizmo del editor) y no deben sobrescribirse. */
  readonly #locked = new Set<Entity>();
  readonly #materials: MaterialCache;
  readonly #unsubscribe: (() => void)[] = [];
  readonly errors: { entity: Entity; message: string }[] = [];

  constructor(
    private readonly world: World,
    private readonly scene: Scene,
    private readonly assets: AssetLoader,
    private readonly shadows?: ShadowGenerator,
    graphical = false,
  ) {
    this.#materials = new MaterialCache(scene, graphical);
    this.#unsubscribe.push(
      world.onAdded(Renderable, (e, data) => this.#create(e, data)),
      world.onRemoved(Renderable, (e) => this.#destroy(e)),
    );
    for (const e of world.query(Renderable)) this.#create(e, world.require(e, Renderable));
  }

  getNode(entity: Entity): TransformNode | undefined {
    return this.#nodes.get(entity)?.node;
  }

  model(entity: Entity) {
    return this.#nodes.get(entity)?.model;
  }

  isReady(entity: Entity): boolean {
    return this.#nodes.get(entity)?.ready ?? false;
  }

  get nodeCount(): number {
    return this.#nodes.size;
  }

  lock(entity: Entity): void {
    this.#locked.add(entity);
  }

  unlock(entity: Entity): void {
    this.#locked.delete(entity);
  }

  update(world: World): void {
    for (const [entity, { node }] of this.#nodes) {
      if (this.#locked.has(entity)) continue;
      const t = world.get(entity, Transform);
      if (t) applyTransform(node, t);
    }
  }

  #light(mesh: AbstractMesh, data: ComponentData<typeof Renderable>) {
    if (!this.shadows || !data.visible || data.material.style === "wireframe" || !mesh.isVisible) return;
    mesh.receiveShadows = true;
    if (data.material.opacity < 1 || mesh.material?.needAlphaBlendingForMesh(mesh)) return;
    this.shadows.addShadowCaster(mesh, false);
    mesh.onDisposeObservable.addOnce(() => this.shadows?.removeShadowCaster(mesh, false));
  }

  #create(entity: Entity, data: ComponentData<typeof Renderable>): void {
    this.#destroy(entity);
    const name = `e${entity}`;
    let entry: NodeEntry;
    if (data.shape.kind === "model") {
      const node = new TransformNode(name, this.scene);
      entry = { node, ready: false };
      entry.model = this.assets.instantiate(data.shape.asset, node);
      entry.model.then(
        () => {
          entry.ready = true;
          for (const m of node.getChildMeshes()) {
            m.isVisible = data.visible;
            this.#light(m, data);
          }
        },
        (err: unknown) => {
          this.errors.push({ entity, message: (err as Error).message });
          entry.ready = true;
        },
      );
    } else {
      const mesh = createPrimitive(name, data.shape, this.scene, data.material.style === "grid");
      mesh.material = this.#materials.get(data.material, data.shape.kind);
      mesh.isVisible = data.visible;
      this.#light(mesh, data);
      entry = { node: mesh, ready: true };
    }
    entry.node.metadata = { entity };
    const t = this.world.get(entity, Transform);
    if (t) applyTransform(entry.node, t);
    this.#nodes.set(entity, entry);
  }

  #destroy(entity: Entity): void {
    const entry = this.#nodes.get(entity);
    if (!entry) return;
    entry.node.dispose(false, false);
    this.#nodes.delete(entity);
  }

  dispose(): void {
    this.#unsubscribe.forEach((fn) => fn());
    for (const entity of [...this.#nodes.keys()]) this.#destroy(entity);
    this.#materials.dispose();
  }
}

function createPrimitive(
  name: string,
  shape: Exclude<Shape, { kind: "model" }>,
  scene: Scene,
  grid: boolean,
): AbstractMesh {
  switch (shape.kind) {
    case "box": {
      const [width, height, depth] = shape.size;
      const uv = (u: number, v: number) => new Vector4(-u / 8, -v / 8, u / 8, v / 8);
      const faceUV = grid
        ? [
            uv(width, height),
            uv(width, height),
            uv(depth, height),
            uv(depth, height),
            uv(width, depth),
            uv(width, depth),
          ]
        : undefined;
      return CreateBox(name, { width, height, depth, ...(faceUV && { faceUV }) }, scene);
    }
    case "sphere":
      return CreateSphere(name, { diameter: shape.diameter, segments: 24 }, scene);
    case "cylinder":
      return CreateCylinder(
        name,
        {
          height: shape.height,
          diameter: shape.diameter,
          tessellation: 48,
          faceUV: [new Vector4(0, 0, 1, 1), new Vector4(0.5, 0.5, 0.5, 0.5), new Vector4(0, 0, 1, 1)],
        },
        scene,
      );
    case "capsule":
      return CreateCapsule(name, { height: shape.height, radius: shape.radius, tessellation: 16 }, scene);
    case "torus":
      return CreateTorus(
        name,
        {
          // Babylon mide el diámetro hasta el centro del tubo; el componente, por fuera.
          diameter: Math.max(shape.diameter - shape.thickness, shape.thickness * 0.1),
          thickness: shape.thickness,
          tessellation: 32,
        },
        scene,
      );
  }
}

export function applyTransform(node: TransformNode, t: ComponentData<typeof Transform>): void {
  node.position.set(t.position[0], t.position[1], t.position[2]);
  const [x, y, z, w] = t.rotation;
  if (node.rotationQuaternion) node.rotationQuaternion.set(x, y, z, w);
  else node.rotationQuaternion = new Quaternion(x, y, z, w);
  node.scaling.set(t.scale[0], t.scale[1], t.scale[2]);
}

export function readTransform(node: TransformNode, t: ComponentData<typeof Transform>): void {
  const p: Vector3 = node.position;
  t.position = [p.x, p.y, p.z];
  const q = node.rotationQuaternion;
  if (q) t.rotation = [q.x, q.y, q.z, q.w];
  const s = node.scaling;
  t.scale = [s.x, s.y, s.z];
}
