/**
 * Mensajes entre el host (motor) y el sandbox de un plugin (Web Worker, worker_threads o, en el futuro,
 * isolated-vm). El host nunca confía en lo que llega del sandbox: todo se valida con estos esquemas.
 */
import { z } from "zod";
import type { Capability, PluginManifest, PlayerInputView } from "@universe/plugin-sdk";

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const entityRef = z
  .number()
  .int()
  .refine((n) => n !== 0, "Id de entidad no válido");
const componentName = z.string().max(96);
const text = z.string().max(2000);

export const commandSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    ref: z.number().int().negative(),
    components: z.record(componentName, z.unknown()),
  }),
  z.object({ op: z.literal("set"), entity: entityRef, component: componentName, data: z.unknown() }),
  z.object({ op: z.literal("remove"), entity: entityRef, component: componentName }),
  z.object({ op: z.literal("destroy"), entity: entityRef }),
  z.object({ op: z.literal("addVelocity"), entity: entityRef, v: vec3 }),
  z.object({ op: z.literal("impulse"), entity: entityRef, v: vec3 }),
]);
export type Command = z.infer<typeof commandSchema>;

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
  | { t: "load"; manifest: PluginManifest; granted: Capability[]; code: string }
  | {
      t: "tick";
      tick: number;
      dt: number;
      /** sistema → consulta → entidades */
      views: Record<string, Record<string, EntitySnapshot[]>>;
      inputs: Record<string, PlayerInputView> | null;
      /** Ids definitivos de entidades creadas en lotes anteriores: [provisional, definitivo]. */
      created: [number, number][];
      rejected: Rejection[];
    }
  | { t: "unload" };
