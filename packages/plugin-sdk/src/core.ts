import type { Quat, Vec3 } from "./api.js";

/**
 * Nombres y tipos de los componentes del núcleo, para leerlos desde un plugin.
 * Son la vista de datos de `packages/engine/src/components/core.ts` (un test comprueba que coinciden).
 */
export const CORE = {
  Transform: "core:Transform",
  Name: "core:Name",
  Renderable: "core:Renderable",
  PhysicsBody: "core:PhysicsBody",
  CharacterController: "core:CharacterController",
  PlayerControlled: "core:PlayerControlled",
  SpawnPoint: "core:SpawnPoint",
} as const;

/** Para personajes, `position` es el centro de la cápsula. */
export interface TransformData {
  position: Vec3;
  rotation: Quat;
  scale: Vec3;
}

export interface NameData {
  value: string;
}

export type ShapeData =
  | { kind: "box"; size: Vec3 }
  | { kind: "sphere"; diameter: number }
  | { kind: "cylinder"; height: number; diameter: number }
  | { kind: "capsule"; height: number; radius: number }
  | { kind: "torus"; diameter: number; thickness: number }
  | { kind: "model"; asset: string };

export interface RenderableData {
  shape: ShapeData;
  material: { color: string; style: "standard" | "grid" | "wireframe"; opacity: number };
  visible: boolean;
}

export interface PhysicsBodyData {
  motion: "static" | "dynamic" | "animated";
  shape: "box" | "sphere" | "capsule" | "cylinder" | "convex-hull" | "mesh";
  mass: number;
  friction: number;
  restitution: number;
}

export interface CharacterControllerData {
  walkSpeed: number;
  runSpeed: number;
  jumpSpeed: number;
  height: number;
  radius: number;
  airControl: number;
}

export interface PlayerControlledData {
  playerId: string;
}

export interface SpawnPointData {
  tag: string;
}
