import { z } from "zod";

/**
 * Las cuentas son solo de Steam (ADR 0009): a un jugador se le identifica por su SteamID64,
 * un número de 17 cifras que empieza por 7656119.
 */
export const steamId64 = z
  .string()
  .regex(/^7656119\d{10}$/, "Debe ser un SteamID64 (17 cifras, empieza por 7656119)");

/**
 * Configuración de un servidor dedicado (`server.yaml`).
 * Los servidores los alojan los jugadores: cada operador decide visibilidad, capacidad y plugins.
 */
export const serverConfigSchema = z
  .object({
    name: z.string().min(1).max(64),
    port: z.number().int().min(0).max(65535).default(7777),
    /** private: solo con dirección/contraseña · unlisted: con código, sin listar · public: aparece en el directorio. */
    visibility: z.enum(["private", "unlisted", "public"]).default("private"),
    /** Contraseña de acceso al servidor (opcional). No es una cuenta: las cuentas son de Steam. */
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
     * steam: identidad de Steam (token firmado por la plataforma con el SteamID como sujeto, o ticket de Steam).
     * none: sin identidad; solo en servidores privados o no listados (LAN, amigos).
     */
    auth: z.enum(["steam", "none"]).default("steam"),
    /** SteamID64 de los administradores. */
    bans: z.array(steamId64).default([]),
    admins: z.array(steamId64).default([]),
    /** Si no está vacía, solo pueden entrar estos SteamID64. */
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
        message: "Un servidor público necesita identidad de Steam (auth: steam).",
      });
    }
    if (cfg.auth === "none" && (cfg.bans.length || cfg.admins.length || cfg.whitelist.length)) {
      ctx.addIssue({
        code: "custom",
        path: ["auth"],
        message: "bans, admins y whitelist usan SteamID64: necesitan auth: steam.",
      });
    }
  });

export type ServerConfig = z.infer<typeof serverConfigSchema>;
export type ServerConfigInput = z.input<typeof serverConfigSchema>;

/** Información pública de un servidor. Nunca incluye la contraseña ni las listas de cuentas. */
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
