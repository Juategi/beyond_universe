import { z } from "zod";

export const worldId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
export const libraryMeta = z.object({
  version: z.literal(1),
  worlds: z.record(worldId, z.object({ template: worldId.optional(), trashedAt: z.string().optional() })),
});
export const hostRequest = z.strictObject({
  world: worldId,
  name: z.string().trim().min(1).max(64),
  bind: z.ipv4(),
  port: z.int().min(0).max(65535),
  maxPlayers: z.int().min(2).max(1000),
  password: z.string().min(4).max(128).nullable(),
});
export type HostRequest = z.infer<typeof hostRequest>;
export const childRequest = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("start"),
    settings: hostRequest,
    document: z.unknown(),
    directory: z.string().min(1),
  }),
  z.strictObject({ type: z.literal("stop") }),
]);
export const childReply = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready"), port: z.int().positive().max(65535) }),
  z.object({ type: z.literal("error"), message: z.string().max(400) }),
]);
