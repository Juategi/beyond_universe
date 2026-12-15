import { z } from "zod";
import { ComponentRegistry, defineComponent } from "../ecs/component.js";

export const vec3 = z.tuple([z.number(), z.number(), z.number()]);
export const quat = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color en formato #rrggbb");
export type Vec3 = z.infer<typeof vec3>;
export type Quat = z.infer<typeof quat>;

/** Posición, rotación (cuaternión x, y, z, w) y escala. Para personajes, `position` es el centro de la cápsula. */
export const Transform = defineComponent(
  "core:Transform",
  z.object({
    position: vec3.default([0, 0, 0]),
    rotation: quat.default([0, 0, 0, 1]),
    scale: vec3.default([1, 1, 1]),
  }),
);

export const Name = defineComponent("core:Name", z.object({ value: z.string().min(1).max(64) }));

const positive = z.number().positive();

export const shapeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("box"), size: vec3.default([1, 1, 1]) }),
  z.object({ kind: z.literal("sphere"), diameter: positive.default(1) }),
  z.object({ kind: z.literal("cylinder"), height: positive.default(1), diameter: positive.default(1) }),
  z.object({ kind: z.literal("capsule"), height: positive.default(1.8), radius: positive.default(0.4) }),
  /** Anillo en el plano XZ (como un donut tumbado): `diameter` exterior y grosor del tubo. */
  z.object({ kind: z.literal("torus"), diameter: positive.default(2), thickness: positive.default(0.2) }),
  /** Modelo glTF/GLB. Solo rutas relativas a la carpeta de assets o URIs `data:` (ver `isAllowedAssetUrl`). */
  z.object({ kind: z.literal("model"), asset: z.string().min(1).max(2048) }),
]);
export type Shape = z.infer<typeof shapeSchema>;

export const materialSchema = z.object({
  color: hexColor.default("#9aa4b8"),
  /** `grid`: retícula de «obra en construcción» · `wireframe`: solo aristas. */
  style: z.enum(["standard", "grid", "wireframe"]).default("standard"),
  opacity: z.number().min(0).max(1).default(1),
});

/** Representación visual. El núcleo la traduce a mallas de Babylon; los plugins solo ven estos datos. */
export const Renderable = defineComponent(
  "core:Renderable",
  z.object({
    shape: shapeSchema,
    material: materialSchema.prefault({}),
    visible: z.boolean().default(true),
  }),
);

/** Cuerpo físico. La forma se ajusta a la malla del `Renderable` de la misma entidad. */
export const PhysicsBody = defineComponent(
  "core:PhysicsBody",
  z.object({
    motion: z.enum(["static", "dynamic", "animated"]).default("static"),
    shape: z.enum(["box", "sphere", "capsule", "cylinder", "convex-hull", "mesh"]).default("box"),
    mass: z.number().min(0).default(1),
    friction: z.number().min(0).max(10).default(0.5),
    restitution: z.number().min(0).max(1).default(0),
  }),
);

/** Personaje controlable (cápsula cinemática de Havok). */
export const CharacterController = defineComponent(
  "core:CharacterController",
  z.object({
    walkSpeed: z.number().min(0).max(50).default(4.5),
    runSpeed: z.number().min(0).max(80).default(8),
    jumpSpeed: z.number().min(0).max(50).default(6),
    height: positive.max(10).default(1.8),
    radius: positive.max(5).default(0.4),
    /** 0 = sin control en el aire, 1 = control total. */
    airControl: z.number().min(0).max(1).default(0.3),
  }),
);

/** Indica qué jugador controla la entidad. En solitario el jugador es `local`. */
export const PlayerControlled = defineComponent(
  "core:PlayerControlled",
  z.object({ playerId: z.string().min(1) }),
);

/** Punto de aparición de jugadores. */
export const SpawnPoint = defineComponent(
  "core:SpawnPoint",
  z.object({ tag: z.string().default("default") }),
);

export const CORE_COMPONENTS = [
  Transform,
  Name,
  Renderable,
  PhysicsBody,
  CharacterController,
  PlayerControlled,
  SpawnPoint,
] as const;

export function createCoreRegistry(): ComponentRegistry {
  return new ComponentRegistry().register(...CORE_COMPONENTS);
}
