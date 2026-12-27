import { z } from "zod";

/**
 * Accounts are Steam only (ADR 0009): a player is identified by their SteamID64,
 * a 17-digit number starting with 7656119.
 */
export const steamId64 = z
  .string()
  .regex(/^7656119\d{10}$/, "Must be a SteamID64 (17 digits, starting with 7656119)");

/**
 * Configuration of a dedicated server (`server.yaml`).
 * Servers are hosted by players: each operator decides visibility, capacity and plugins.
 */
export const serverConfigSchema = z
  .object({
    name: z.string().min(1).max(64),
    port: z.number().int().min(0).max(65535).default(7777),
    /** private: address/password only · unlisted: with a code, not listed · public: appears in the directory. */
    visibility: z.enum(["private", "unlisted", "public"]).default("private"),
    /** Server access password (optional). It is not an account: accounts are Steam accounts. */
    password: z.string().min(4).max(128).nullable().default(null),
    maxPlayers: z.number().int().min(1).max(1000).default(16),
    tickRate: z.number().int().min(10).max(120).default(30),
    world: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
      .default("genesis"),
    gameMode: z.string().min(1).default("free"),
    universeVersion: z.string().regex(/^\d+\.\d+\.\d+/),
    plugins: z
      .record(z.string().regex(/^[a-z][a-z0-9-]{0,63}$/), z.string().regex(/^\d+\.\d+\.\d+$/))
      .default({}),
    allowUnofficialPlugins: z.boolean().default(false),
    /**
     * steam: Steam identity (token signed by the platform with the SteamID as subject, or a Steam ticket).
     * none: no identity; only on private or unlisted servers (LAN, friends).
     */
    auth: z.enum(["steam", "none"]).default("steam"),
    /** SteamID64s of the administrators. */
    bans: z.array(steamId64).default([]),
    admins: z.array(steamId64).default([]),
    /** If not empty, only these SteamID64s can join. */
    whitelist: z.array(steamId64).default([]),
    backups: z
      .object({
        everyMinutes: z.number().int().min(1).max(35000).default(30),
        keep: z.number().int().min(1).default(20),
      })
      .default({ everyMinutes: 30, keep: 20 }),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    if (cfg.visibility === "public" && cfg.auth === "none") {
      ctx.addIssue({
        code: "custom",
        path: ["auth"],
        message: "A public server needs Steam identity (auth: steam).",
      });
    }
    if (cfg.auth === "none" && (cfg.bans.length || cfg.admins.length || cfg.whitelist.length)) {
      ctx.addIssue({
        code: "custom",
        path: ["auth"],
        message: "bans, admins and whitelist use SteamID64: they need auth: steam.",
      });
    }
  });

export type ServerConfig = z.infer<typeof serverConfigSchema>;
export type ServerConfigInput = z.input<typeof serverConfigSchema>;

/** Public information about a server. Never includes the password or the account lists. */
export interface PublicServerInfo {
  name: string;
  visibility: ServerConfig["visibility"];
  passwordProtected: boolean;
  players: { online: number; max: number };
  world: string;
  gameMode: string;
  universeVersion: string;
  protocolVersion: string;
  plugins: Record<string, string>;
  modified: boolean;
}

export function toPublicServerInfo(
  cfg: ServerConfig,
  state: { online: number; protocolVersion: string; officialPlugins?: ReadonlySet<string> },
): PublicServerInfo {
  const official = state.officialPlugins ?? new Set<string>();
  return {
    name: cfg.name,
    visibility: cfg.visibility,
    passwordProtected: cfg.password !== null,
    players: { online: state.online, max: cfg.maxPlayers },
    world: cfg.world,
    gameMode: cfg.gameMode,
    universeVersion: cfg.universeVersion,
    protocolVersion: state.protocolVersion,
    plugins: { ...cfg.plugins },
    modified: Object.keys(cfg.plugins).some((id) => !official.has(id)),
  };
}
