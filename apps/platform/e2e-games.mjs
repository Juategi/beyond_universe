// Solo lo importa el proceso local de Playwright. No se distribuye con la plataforma.
import { createServer } from "node:http";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { publicKey, secret, hash } from "./src/steam.ts";

export async function gameRoutes(app, db, cfg) {
  const token = "us_" + secret(),
    key = publicKey(cfg.key);
  const address = "http://127.0.0.1:7781";
  const docker = process.env.DOCKER_MULTIPLAYER === "1";
  const name = "universe-test-" + randomUUID();
  const owner = "76561198000000002";
  await db.execute(sql`insert into servers(id,owner,hash) values(${randomUUID()},${owner},${hash(token)})`);
  app.get("/api/e2e/second", async (_req, reply) => {
    const cookie = secret();
    await db.execute(sql`insert into sessions values(${hash(cookie)},${owner},${Date.now() + 600000})`);
    return reply
      .setCookie("universe", cookie, { httpOnly: true, path: "/api" })
      .redirect(cfg.origin + "/?renderer=null");
  });
  let running, relay;
  const run = (...args) => promisify(execFile)("docker", args, { timeout: 25000 });
  async function stop() {
    if (!running) return;
    if (docker) await run("stop", "-t", "6", name);
    else await running.close();
    running = null;
  }
  async function start(visibility) {
    const config = {
      name: "Carrera de Playwright",
      auth: "steam",
      world: "circuito",
      gameMode: "checkpoint-race",
      universeVersion: "0.1.0",
      visibility,
      maxPlayers: 2,
      admins: [owner],
    };
    if (docker) {
      if (!relay) {
        // Docker Desktop y Linux. El único mensaje admitido es el latido con esta clave efímera.
        relay = createServer(async (req, res) => {
          if (
            req.headers.authorization !== "Bearer " + token ||
            req.method !== "POST" ||
            req.url !== "/api/servers/heartbeat"
          ) {
            res.writeHead(403).end();
            return;
          }
          let body = "";
          for await (const part of req) body += part;
          const result = await app.inject({
            method: "POST",
            url: req.url,
            headers: { "content-type": "application/json", authorization: req.headers.authorization },
            payload: body,
          });
          res.writeHead(result.statusCode).end();
        });
        await new Promise((resolve) => relay.listen(3181, "0.0.0.0", resolve));
      }
      await run(
        "run",
        "--rm",
        "-d",
        "--name",
        name,
        "-p",
        "127.0.0.1:7781:7777",
        ...(process.platform === "linux" ? ["--add-host", "host.docker.internal:host-gateway"] : []),
        "-e",
        "DIRECTORY_URL=http://host.docker.internal:3181",
        "-e",
        "DIRECTORY_TOKEN=" + token,
        "-e",
        "SERVER_ADDRESS=" + address,
        "-e",
        "PLATFORM_PUBLIC_KEY=" + key.trim().replaceAll("\n", "\\n"),
        "-e",
        "CONFIG=" + JSON.stringify(config),
        "--entrypoint",
        "sh",
        "universe-server:local",
        "-ec",
        'printf "%s" "$CONFIG" > /tmp/server.yaml && exec node --no-node-snapshot apps/dedicated-server/dist/cli.js -c /tmp/server.yaml --data /data',
      );
      running = true;
    } else {
      const { startServer } = await import("../dedicated-server/dist/server.js");
      const { parseServerConfig } = await import("../dedicated-server/dist/config.js");
      running = await startServer(parseServerConfig(JSON.stringify(config)), {
        port: 7781,
        bind: "127.0.0.1",
        token,
        key,
        address,
        directory: "http://127.0.0.1:3180",
      });
    }
  }
  app.post("/api/e2e/game/:mode", async (req) => {
    await stop();
    const mode = req.params.mode;
    if (mode === "private" || mode === "public") await start(mode);
    return { docker };
  });
  app.addHook("onClose", async () => {
    await stop();
    relay?.close();
  });
}
