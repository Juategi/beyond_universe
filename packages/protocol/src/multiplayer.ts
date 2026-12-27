import { z } from "zod";
import { serverConfigSchema } from "./server-config.js";

const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const count = z.int().min(0).max(1000);
const identifier = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const config = serverConfigSchema.shape;
export const serverInfoSchema = z
  .object({
    name: config.name,
    world: config.world,
    gameMode: identifier,
    visibility: config.visibility,
    auth: config.auth,
    passwordProtected: z.boolean(),
    modified: z.boolean(),
    players: z.object({ online: count, max: count.min(1) }),
    universeVersion: version,
    protocolVersion: version,
    plugins: config.plugins,
    lock: z
      .array(
        z.object({
          id: identifier,
          version,
          integrity: z.string().regex(/^sha256-[A-Za-z0-9+/]{43}=$/),
          permissions: z.array(z.string().max(64)).max(32),
        }),
      )
      .max(64),
    instance: z.uuid(),
  })
  .refine(
    (s) =>
      s.players.online <= s.players.max &&
      Object.keys(s.plugins).length === s.lock.length &&
      new Set(s.lock.map((p) => p.id)).size === s.lock.length &&
      s.lock.every((p) => s.plugins[p.id] === p.version),
  );
export type ServerInfo = z.infer<typeof serverInfoSchema>;

export const originSchema = z
  .string()
  .max(256)
  .refine((raw) => {
    try {
      const url = new URL(raw);
      return url.origin === raw && ["http:", "https:"].includes(url.protocol);
    } catch {
      return false;
    }
  }, "An HTTP or HTTPS origin is required, without paths or credentials.");
export const directorySchema = z.array(z.object({ address: originSchema, info: serverInfoSchema }));
export const accessSchema = z.strictObject({
  instance: z.uuid(),
  protocolVersion: version,
  token: z.string().max(2048).optional(),
  password: z.string().max(128).optional(),
});
const seatId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
// Do not accept redirects to another machine when consuming a seat reservation.
export const seatSchema = z.object({
  roomId: seatId,
  sessionId: seatId,
  processId: seatId,
  name: z.literal("world"),
});
const axis = z.number().min(-1).max(1);
export const inputSchema = z.strictObject({
  seq: z.int().nonnegative(),
  move: z.strictObject({ x: axis, y: axis }).refine((m) => Math.hypot(m.x, m.y) <= 1.000001),
  jump: z.boolean(),
  sprint: z.boolean(),
  yaw: z.number().min(-100000).max(100000),
});
export const actionSchema = z.strictObject({ plugin: identifier, action: z.string().min(1).max(48) });
export const adminSchema = z.enum(["save", "backup", "kick", "ban", "unban", "players", "restart"]);
