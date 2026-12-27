import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { ComponentData, Entity } from "../ecs/component.js";
import type { PhysicsBody, Vec3 } from "../components/core.js";

export interface CharacterSupport {
  /** Standing on a stable surface (can jump). */
  supported: boolean;
  /** On a slope that is too steep. */
  sliding: boolean;
}

/** Kinematic capsule of a character. */
export interface CharacterHandle {
  getPosition(): Vec3;
  setPosition(position: Vec3): void;
  getVelocity(): Vec3;
  setVelocity(velocity: Vec3): void;
  checkSupport(dt: number): CharacterSupport;
  /** Moves the capsule at its current velocity, resolving collisions. */
  integrate(dt: number, support: CharacterSupport, gravity: Vec3): void;
}

/**
 * Boundary between the engine and the physics library. Today it is implemented by Havok (`HavokPhysics`);
 * if the authoritative server needs strict determinism, it can be replaced with Rapier.
 */
export interface PhysicsPort {
  readonly backend: string;
  addBody(entity: Entity, node: TransformNode, body: ComponentData<typeof PhysicsBody>): void;
  removeBody(entity: Entity): void;
  hasBody(entity: Entity): boolean;
  /** Applies an impulse (N·s) at the center of mass of a dynamic body. `false` if there is no dynamic body. */
  applyImpulse(entity: Entity, impulse: Vec3): boolean;
  /** Adds a velocity change (m/s) to a dynamic body, whatever its mass. `false` if there is no dynamic body. */
  addVelocity(entity: Entity, deltaV: Vec3): boolean;
  createCharacter(entity: Entity, position: Vec3, shape: { height: number; radius: number }): CharacterHandle;
  getCharacter(entity: Entity): CharacterHandle | undefined;
  removeCharacter(entity: Entity): void;
  /** Advances the simulation of dynamic bodies by `dt` seconds. */
  step(dt: number): void;
  dispose(): void;
}
