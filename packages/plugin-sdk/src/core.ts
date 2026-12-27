import type { Quat, Vec3 } from "./api.js";

/**
 * Names and types of the core components, for reading them from a plugin.
 * They are the data view of `packages/engine/src/components/core.ts` (a test checks that they match).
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

/** For characters, `position` is the center of the capsule. */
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
