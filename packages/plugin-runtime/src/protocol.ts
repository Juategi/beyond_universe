/**
 * Mensajes entre el host (motor) y el sandbox de un plugin (Web Worker, worker_threads o
 * isolated-vm). El host nunca confía en lo que llega del sandbox: todo se valida con estos esquemas.
 */
import { z } from "zod";
import {
  UI_LIMITS,
  type Capability,
  type PlayerInfo,
  type PluginManifest,
  type PlayerInputView,
  type UiNode,
} from "@universe/plugin-sdk";

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const entityRef = z
  .number()
  .int()
  .refine((n) => n !== 0, "Id de entidad no válido");
const componentName = z.string().max(96);
const text = z.string().max(2000);

export const broadcastSchema = z.object({
  plugin: z.string().regex(/^[a-z][a-z0-9-]{1,47}$/),
  message: z.string().trim().min(1).max(200),
});
export const commandSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    ref: z.number().int().negative(),
    components: z.record(componentName, z.unknown()),
  }),
  z.object({ op: z.literal("set"), entity: entityRef, component: componentName, data: z.unknown() }),
  z.object({ op: z.literal("remove"), entity: entityRef, component: componentName }),
  z.object({ op: z.literal("broadcast"), message: broadcastSchema.shape.message }),
  z.object({ op: z.literal("destroy"), entity: entityRef }),
  z.object({ op: z.literal("addVelocity"), entity: entityRef, v: vec3 }),
  z.object({ op: z.literal("impulse"), entity: entityRef, v: vec3 }),
]);
export type Command = z.infer<typeof commandSchema>;

const uiText = z.string().max(UI_LIMITS.text);
const tickRef = z.number().int().nonnegative();

/** Árbol de UI declarativa. Además del esquema, `checkUiTree` limita la profundidad y el número de nodos. */
export const uiNodeSchema: z.ZodType<UiNode> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("text"),
      text: uiText,
      variant: z.enum(["title", "big", "normal", "muted", "accent"]).optional(),
    }),
    z.object({
      type: z.literal("timer"),
      since: tickRef,
      until: tickRef.optional(),
      label: uiText.optional(),
    }),
    z.object({
      type: z.literal("progress"),
      value: z.number(),
      max: z.number().positive(),
      label: uiText.optional(),
    }),
    z.object({ type: z.literal("button"), label: uiText.min(1), action: z.string().min(1).max(48) }),
    z.object({
      type: z.literal("list"),
      items: z.array(z.object({ label: uiText, value: uiText })).max(UI_LIMITS.items),
    }),
    z.object({
      type: z.literal("stack"),
      direction: z.enum(["row", "column"]).optional(),
      children: z.array(uiNodeSchema).max(UI_LIMITS.children),
    }),
  ]),
) as z.ZodType<UiNode>;

/** Devuelve un motivo si el árbol supera los límites, o `null` si es aceptable. */
export function checkUiTree(node: UiNode): string | null {
  let count = 0;
  const walk = (n: UiNode, depth: number): string | null => {
    if (++count > UI_LIMITS.nodes) return `más de ${UI_LIMITS.nodes} nodos`;
    if (depth > UI_LIMITS.depth) return `más de ${UI_LIMITS.depth} niveles`;
    if (n.type === "stack")
      for (const c of n.children) {
        const r = walk(c, depth + 1);
        if (r) return r;
      }
    return null;
  };
  return walk(node, 1);
}

export const matchResultSchema = z.object({
  winners: z.array(z.string().max(64)).max(64),
  reason: z.string().min(1).max(200),
  time: z.number().nonnegative().optional(),
  details: z
    .array(z.object({ label: uiText, value: uiText }))
    .max(32)
    .optional(),
});

const logEntry = z.object({ level: z.enum(["info", "warn", "error"]), message: text });
export type GuestLog = z.infer<typeof logEntry>;

export const guestMessageSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("ready"),
    components: z
      .array(z.object({ name: componentName, version: z.number().int().positive(), schema: z.unknown() }))
      .max(64),
    prefabs: z
      .array(
        z.object({
          id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
          label: z.string().min(1).max(48),
          description: z.string().max(300).optional(),
          components: z.record(componentName, z.unknown()),
        }),
      )
      .max(64),
    systems: z
      .array(
        z.object({
          name: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
          queries: z.record(z.string().max(48), z.array(componentName).min(1).max(8)),
        }),
      )
      .max(16),
    /** JSON Schema de las reglas (solo Game Modes). */
    rules: z.unknown().optional(),
    logs: z.array(logEntry).max(50),
  }),
  z.object({ t: z.literal("fatal"), message: text }),
  z.object({
    t: z.literal("result"),
    tick: z.number().int().nonnegative(),
    cpuMs: z.number().nonnegative(),
    commands: z.array(commandSchema),
    logs: z.array(logEntry).max(50),
    errors: z.array(text).max(16),
    /** Solo si cambió desde el último tick. `null` quita el elemento. */
    ui: z
      .object({
        huds: z
          .array(z.tuple([z.string().max(64), z.unknown()]))
          .max(1000)
          .optional(),
        hud: z.unknown().optional(),
        screen: z.unknown().optional(),
      })
      .optional(),
    victory: z.unknown().optional(),
  }),
]);
export type GuestMessage = z.infer<typeof guestMessageSchema>;
export type ReadyMessage = Extract<GuestMessage, { t: "ready" }>;
export type ResultMessage = Extract<GuestMessage, { t: "result" }>;

export interface EntitySnapshot {
  id: number;
  owned: boolean;
  /** Solo los componentes que pide la consulta. */
  c: Record<string, unknown>;
}

export interface Rejection {
  op: Command["op"];
  entity?: number;
  reason: string;
}

export type HostMessage =
  | {
      t: "load";
      manifest: PluginManifest;
      granted: Capability[];
      code: string;
      /** Solo para el Game Mode activo del mundo. */
      gameMode?: { rules: Record<string, unknown> };
    }
  | {
      t: "tick";
      tick: number;
      dt: number;
      fixedDt: number;
      /** sistema → consulta → entidades */
      views: Record<string, Record<string, EntitySnapshot[]>>;
      inputs: Record<string, PlayerInputView> | null;
      /** Con `players.read`. */
      players: PlayerInfo[] | null;
      /** Botones de la UI de este plugin pulsados desde el último tick. */
      uiEvents: { action: string; player: string }[];
      /** Ids definitivos de entidades creadas en lotes anteriores: [provisional, definitivo]. */
      created: [number, number][];
      rejected: Rejection[];
    }
  | { t: "unload" };
