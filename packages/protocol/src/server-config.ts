import { z } from "zod";

/** Identificador de cuenta emitido por la plataforma. */
const accountId = z.string().regex(/^acc_[A-Za-z0-9]+$/, "Debe ser un id de cuenta (acc_...)");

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
    password: z.string().min(4).max(128).nullable().default(null),
    maxPlayers: z.number().int().min(1).max(1000).default(16),
    tickRate: z.number().int().min(10).max(120).default(30),
    world: z.string().min(1).default("genesis"),
    gameMode: z.string().min(1).default("free"),
    universeVersion: z.string().regex(/^\d+\.\d+\.\d+/),
    plugins: z.record(z.string(), z.string()).default({}),
    allowUnofficialPlugins: z.boolean().default(false),
    /** platform: tokens firmados por la plataforma · steam: tickets de Steam · none: LAN sin identidad. */
    auth: z.enum(["platform", "steam", "none"]).default("platform"),
    admins: z.array(accountId).default([]),
    whitelist: z.array(accountId).default([]),
    backups: z
      .object({
        everyMinutes: z.number().int().min(1).default(30),
        keep: z.number().int().min(1).default(20),
      })
      .default({ everyMinutes: 30, keep: 20 }),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.visibility === "public" && cfg.auth === "none") {
      ctx.addIssue({
        code: "custom",
        path: ["auth"],
        message: "Un servidor público no puede funcionar sin autenticación (auth: none).",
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
