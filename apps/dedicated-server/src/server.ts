import { createServer, type Server } from "node:http";
import { randomUUID, createHmac } from "node:crypto";
import { parseWorldDocument, type WorldDocument } from "@universe/engine/storage";
import { matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import {
  PROTOCOL_VERSION,
  originSchema,
  serverInfoSchema,
  seatSchema,
  toPublicServerInfo,
  type ServerConfig,
} from "@universe/protocol";
import { isCompatible, UNIVERSE_VERSION } from "@universe/shared";
import { authorize } from "./access.js";
import { makeRoom } from "./room.js";
import { Storage } from "./storage.js";

export interface RunningServer {
  http: Server;
  port: number;
  close(): Promise<void>;
  command(line: string): Promise<string>;
}
interface Options {
  /** Solo para el anfitrión local. La copia de SQLite tiene prioridad después del primer inicio. */
  initialWorld?: WorldDocument;
  port?: number;
  dir?: string;
  address?: string;
  key?: string;
  directory?: string;
  token?: string;
  bind?: string;
}

export async function startServer(config: ServerConfig, opts: Options = {}): Promise<RunningServer> {
  if (!isCompatible(config.universeVersion, UNIVERSE_VERSION))
    throw new Error("Versión del universo incompatible.");
  const instance = randomUUID();
  const address = opts.address ? originSchema.parse(opts.address) : "";
  if (config.auth === "steam" && (!address || !opts.key))
    throw new Error("Steam requiere SERVER_ADDRESS y PLATFORM_PUBLIC_KEY.");
  const listing = config.visibility === "public";
  if (listing && (!opts.directory || !opts.token))
    throw new Error("Faltan DIRECTORY_URL y DIRECTORY_TOKEN para anunciar este servidor.");
  const directory = opts.directory ? originSchema.parse(opts.directory) + "/api/servers/heartbeat" : "";
  const storage = new Storage(config.world, opts.dir);
  const prepare = async () => {
    if (opts.initialWorld) {
      const world = parseWorldDocument(opts.initialWorld);
      if (world.id !== config.world || world.gameMode !== config.gameMode)
        throw new Error("El mundo no coincide con la sala.");
      if (!(await storage.worlds.load(config.world)))
        await storage.save(world, "Copia inicial de la biblioteca");
    }
    return makeRoom(config, storage, opts.dir);
  };
  const room = await prepare().catch(async (e) => {
    await storage.close();
    throw e;
  });
  const info = () =>
    serverInfoSchema.parse({
      ...toPublicServerInfo(
        { ...config, plugins: room.content.plugins, universeVersion: UNIVERSE_VERSION },
        { online: room.online(), protocolVersion: PROTOCOL_VERSION, officialPlugins: room.content.official },
      ),
      auth: config.auth,
      instance,
      lock: room.content.lock,
    });
  let roomId: string;
  const attempts = new Map<string, number>();
  const http = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Cache-Control", "no-store");
    const send = (code: number, data: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.method === "OPTIONS") return send(204, null);
    if (req.method === "GET" && req.url === "/health")
      return send(200, { status: "ok", service: "dedicated-server", version: UNIVERSE_VERSION });
    if (req.method === "GET" && req.url === "/info") return send(200, info());
    const challenge = /^\/probe\/([a-f0-9]{32})$/.exec(req.url ?? "")?.[1];
    if (listing && req.method === "GET" && challenge && opts.token)
      return send(200, {
        proof: createHmac("sha256", opts.token).update(challenge).digest("hex"),
        info: info(),
      });
    if (req.method !== "POST" || req.url !== "/join") return send(404, { error: "not_found" });
    const ip = req.socket.remoteAddress ?? "";
    const n = attempts.get(ip) ?? 0;
    if (n >= 30) return send(429, { error: "Demasiados intentos." });
    attempts.set(ip, n + 1);
    let steam;
    try {
      if (req.headers["content-type"] !== "application/json") throw new Error();
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 4096) throw new Error();
      }
      steam = authorize(JSON.parse(body), config, instance, opts.key ?? "", address);
      if (steam && storage.banned(steam)) throw new Error();
    } catch {
      return send(403, { error: "Revisa la contraseña, la sesión Steam y tu acceso al servidor." });
    }
    try {
      return send(200, seatSchema.parse(await matchMaker.joinById(roomId, { steam })));
    } catch {
      return send(409, { error: "No hay plazas disponibles." });
    }
  });
  const transport = new WebSocketTransport({ server: http, maxPayload: 4096 });
  try {
    info();
    await matchMaker.setup();
    matchMaker.defineRoomType("world", room.WorldRoom);
    await matchMaker.accept();
    roomId = (await matchMaker.createRoom("world", {})).roomId;
    await new Promise<void>((resolve, reject) => {
      http.once("error", reject);
      http.listen(opts.port ?? config.port, opts.bind ?? "0.0.0.0", resolve);
    });
  } catch (error) {
    transport.shutdown();
    await matchMaker.gracefullyShutdown().catch(() => {});
    await room.close();
    await storage.close();
    throw error;
  }
  const bound = http.address();
  const port = typeof bound === "object" && bound ? bound.port : config.port;
  const announce = async (active: boolean) => {
    if (!opts.token || !directory) return;
    try {
      const response = await fetch(directory, {
        method: "POST",
        headers: { authorization: "Bearer " + opts.token, "Content-Type": "application/json" },
        body: JSON.stringify({ active, address }),
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error();
    } catch {
      console.warn("No se pudo actualizar el directorio de servidores.");
    }
  };
  let pending = announce(listing);
  const timer = setInterval(() => {
    attempts.clear();
    if (listing) pending = announce(true);
  }, 20000);
  return {
    http,
    port,
    command: room.command,
    async close() {
      room.stop();
      clearInterval(timer);
      await pending;
      if (listing) await announce(false);
      await matchMaker.gracefullyShutdown();
      transport.shutdown();
      try {
        await room.close();
      } finally {
        await storage.close();
      }
    },
  };
}
