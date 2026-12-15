import { createServer, type Server } from "node:http";
import { PROTOCOL_VERSION, toPublicServerInfo, type ServerConfig } from "@universe/protocol";
import { UNIVERSE_VERSION, type HealthResponse } from "@universe/shared";

export interface RunningServer {
  http: Server;
  port: number;
  close(): Promise<void>;
}

/**
 * Fase 0: solo expone /health e /info por HTTP.
 * La sala Colyseus, la simulación autoritativa y SQLite llegan en la Fase 9.
 */
export async function startServer(
  config: ServerConfig,
  opts: { port?: number } = {},
): Promise<RunningServer> {
  const http = createServer((req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET" && req.url === "/health") {
      const body: HealthResponse = { status: "ok", service: "dedicated-server", version: UNIVERSE_VERSION };
      return send(200, body);
    }
    if (req.method === "GET" && req.url === "/info") {
      return send(200, toPublicServerInfo(config, { online: 0, protocolVersion: PROTOCOL_VERSION }));
    }
    send(404, { error: "not_found" });
  });

  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(opts.port ?? config.port, resolve);
  });
  const address = http.address();
  const port = typeof address === "object" && address ? address.port : config.port;

  return {
    http,
    port,
    close: () => new Promise((resolve, reject) => http.close((err) => (err ? reject(err) : resolve()))),
  };
}
