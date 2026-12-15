import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { ComponentData, Entity } from "../ecs/component.js";
import type { PhysicsBody, Vec3 } from "../components/core.js";

export interface CharacterSupport {
  /** Apoyado sobre una superficie estable (puede saltar). */
  supported: boolean;
  /** En una pendiente demasiado inclinada. */
  sliding: boolean;
}

/** Cápsula cinemática de un personaje. */
export interface CharacterHandle {
  getPosition(): Vec3;
  setPosition(position: Vec3): void;
  getVelocity(): Vec3;
  setVelocity(velocity: Vec3): void;
  checkSupport(dt: number): CharacterSupport;
  /** Mueve la cápsula resolviendo colisiones con la velocidad actual. */
  integrate(dt: number, support: CharacterSupport, gravity: Vec3): void;
}

/**
 * Frontera entre el motor y la librería de física. Hoy la implementa Havok (`HavokPhysics`);
 * si el servidor autoritativo necesita determinismo estricto se puede sustituir por Rapier.
 */
export interface PhysicsPort {
  readonly backend: string;
  addBody(entity: Entity, node: TransformNode, body: ComponentData<typeof PhysicsBody>): void;
  removeBody(entity: Entity): void;
  hasBody(entity: Entity): boolean;
  createCharacter(entity: Entity, position: Vec3, shape: { height: number; radius: number }): CharacterHandle;
  getCharacter(entity: Entity): CharacterHandle | undefined;
  removeCharacter(entity: Entity): void;
  /** Avanza la simulación de cuerpos dinámicos `dt` segundos. */
  step(dt: number): void;
  dispose(): void;
}
