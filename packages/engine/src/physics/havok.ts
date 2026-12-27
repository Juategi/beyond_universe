import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import {
  CharacterSupportedState,
  PhysicsCharacterController,
  type CharacterSurfaceInfo,
} from "@babylonjs/core/Physics/v2/characterController.js";
import { PhysicsMotionType, PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate.js";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin.js";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine.js";
import type { Scene } from "@babylonjs/core/scene.js";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent.js";
import HavokPhysicsFactory from "@babylonjs/havok";
import type { ComponentData, Entity } from "../ecs/component.js";
import type { PhysicsBody, Vec3 } from "../components/core.js";
import type { CharacterHandle, CharacterSupport, PhysicsPort } from "./port.js";

/** Initialized Havok WASM module. */
export type HavokModule = Awaited<ReturnType<typeof HavokPhysicsFactory>>;

export interface LoadHavokOptions {
  /** WASM binary (Node, tests, dedicated server). */
  wasmBinary?: ArrayBuffer | Uint8Array;
  /** Resolves the WASM URL (browser). */
  locateFile?: (path: string) => string;
}

export async function loadHavok(options: LoadHavokOptions = {}): Promise<HavokModule> {
  const moduleOptions: Record<string, unknown> = {};
  if (options.wasmBinary) moduleOptions.wasmBinary = options.wasmBinary;
  if (options.locateFile) moduleOptions.locateFile = options.locateFile;
  return HavokPhysicsFactory(moduleOptions);
}

const SHAPES: Record<ComponentData<typeof PhysicsBody>["shape"], PhysicsShapeType> = {
  box: PhysicsShapeType.BOX,
  sphere: PhysicsShapeType.SPHERE,
  capsule: PhysicsShapeType.CAPSULE,
  cylinder: PhysicsShapeType.CYLINDER,
  "convex-hull": PhysicsShapeType.CONVEX_HULL,
  mesh: PhysicsShapeType.MESH,
};

const MOTION = {
  static: PhysicsMotionType.STATIC,
  dynamic: PhysicsMotionType.DYNAMIC,
  animated: PhysicsMotionType.ANIMATED,
} as const;

const toV = (v: Vec3) => new Vector3(v[0], v[1], v[2]);
const fromV = (v: Vector3): Vec3 => [v.x, v.y, v.z];
const DOWN = new Vector3(0, -1, 0);

class HavokCharacter implements CharacterHandle {
  #lastSurface: CharacterSurfaceInfo | null = null;

  constructor(readonly controller: PhysicsCharacterController) {}

  getPosition(): Vec3 {
    return fromV(this.controller.getPosition());
  }
  setPosition(position: Vec3): void {
    this.controller.setPosition(toV(position));
  }
  getVelocity(): Vec3 {
    return fromV(this.controller.getVelocity());
  }
  setVelocity(velocity: Vec3): void {
    this.controller.setVelocity(toV(velocity));
  }
  checkSupport(dt: number): CharacterSupport {
    const info = this.controller.checkSupport(dt, DOWN);
    this.#lastSurface = info;
    return {
      supported: info.supportedState === CharacterSupportedState.SUPPORTED,
      sliding: info.supportedState === CharacterSupportedState.SLIDING,
    };
  }
  integrate(dt: number, _support: CharacterSupport, gravity: Vec3): void {
    const surface = this.#lastSurface ?? this.controller.checkSupport(dt, DOWN);
    this.controller.integrate(dt, surface, toV(gravity));
  }
}

/**
 * Physics with Havok (Babylon physics V2). The simulation step is driven by the engine scheduler
 * (fixed tick), not by Babylon's render loop, so client and server simulate the same way.
 */
export class HavokPhysics implements PhysicsPort {
  readonly backend = "havok";
  readonly #plugin: HavokPlugin;
  readonly #engine: PhysicsEngine;
  readonly #bodies = new Map<Entity, PhysicsAggregate>();
  readonly #characters = new Map<Entity, HavokCharacter>();

  constructor(
    private readonly scene: Scene,
    havok: HavokModule,
    gravity: Vec3,
  ) {
    // false: Havok always advances by the fixed step we pass it.
    this.#plugin = new HavokPlugin(false, havok);
    scene.enablePhysics(toV(gravity), this.#plugin);
    // Disables the automatic step inside scene.render(); step() does it.
    scene.physicsEnabled = false;
    const engine = scene.getPhysicsEngine();
    if (!engine || engine.getPluginVersion() !== 2) throw new Error("Could not start Havok physics V2");
    this.#engine = engine as PhysicsEngine;
  }

  addBody(entity: Entity, node: TransformNode, body: ComponentData<typeof PhysicsBody>): void {
    this.removeBody(entity);
    const mass = body.motion === "dynamic" ? Math.max(body.mass, 0.001) : 0;
    const aggregate = new PhysicsAggregate(
      node,
      SHAPES[body.shape],
      { mass, friction: body.friction, restitution: body.restitution },
      this.scene,
    );
    aggregate.body.setMotionType(MOTION[body.motion]);
    if (body.motion === "animated") aggregate.body.disablePreStep = false;
    this.#bodies.set(entity, aggregate);
  }

  removeBody(entity: Entity): void {
    this.#bodies.get(entity)?.dispose();
    this.#bodies.delete(entity);
  }

  hasBody(entity: Entity): boolean {
    return this.#bodies.has(entity);
  }

  applyImpulse(entity: Entity, impulse: Vec3): boolean {
    const body = this.#dynamicBody(entity);
    if (!body) return false;
    body.applyImpulse(toV(impulse), body.getObjectCenterWorld());
    return true;
  }

  addVelocity(entity: Entity, deltaV: Vec3): boolean {
    const body = this.#dynamicBody(entity);
    if (!body) return false;
    body.setLinearVelocity(body.getLinearVelocity().addInPlace(toV(deltaV)));
    return true;
  }

  #dynamicBody(entity: Entity) {
    const body = this.#bodies.get(entity)?.body;
    return body && body.getMotionType() === PhysicsMotionType.DYNAMIC ? body : undefined;
  }

  createCharacter(
    entity: Entity,
    position: Vec3,
    shape: { height: number; radius: number },
  ): CharacterHandle {
    this.removeCharacter(entity);
    const controller = new PhysicsCharacterController(
      toV(position),
      { capsuleHeight: shape.height, capsuleRadius: shape.radius },
      this.scene,
    );
    const handle = new HavokCharacter(controller);
    this.#characters.set(entity, handle);
    return handle;
  }

  getCharacter(entity: Entity): CharacterHandle | undefined {
    return this.#characters.get(entity);
  }

  removeCharacter(entity: Entity): void {
    this.#characters.get(entity)?.controller.dispose();
    this.#characters.delete(entity);
  }

  step(dt: number): void {
    this.#plugin.executeStep(dt, this.#engine.getBodies());
  }

  dispose(): void {
    for (const e of [...this.#characters.keys()]) this.removeCharacter(e);
    for (const e of [...this.#bodies.keys()]) this.removeBody(e);
    this.scene.disablePhysicsEngine();
  }
}
