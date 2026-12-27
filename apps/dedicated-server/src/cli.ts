#!/usr/bin/env -S node --no-node-snapshot
import { parseArgs } from "node:util";
import { createInterface } from "node:readline";
import { Storage } from "./storage.js";
import { loadServerConfig, ServerConfigError } from "./config.js";
import { startServer } from "./server.js";

const { values } = parseArgs({
  options: {
    restore: { type: "string" },
    data: { type: "string", default: "data" },
    config: { type: "string", short: "c", default: "server.yaml" },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  console.log("Usage: universe-server --config server.yaml [--data data] [--restore backup.sqlite]");
  process.exit(0);
}

try {
  const config = await loadServerConfig(values.config);
  if (values.restore) {
    const storage = new Storage(config.world, values.data);
    try {
      await storage.restore(values.restore);
    } finally {
      await storage.close();
    }
    console.log("World restored as a new revision.");
    process.exit(0);
  }
  const server = await startServer(config, {
    dir: values.data,
    key: process.env.PLATFORM_PUBLIC_KEY?.replaceAll("\\n", "\n") ?? "",
    address: process.env.SERVER_ADDRESS ?? "",
    directory: process.env.DIRECTORY_URL ?? "",
    token: process.env.DIRECTORY_TOKEN ?? "",
    bind: process.env.SERVER_BIND ?? "127.0.0.1",
  });
  if (config.visibility === "unlisted" && process.env.SERVER_ADDRESS)
    console.log("Code: U-" + Buffer.from(process.env.SERVER_ADDRESS).toString("base64"));
  const cli = createInterface({ input: process.stdin, output: process.stdout });
  cli.on("line", (line) => {
    void server
      .command(line)
      .then(console.log, () =>
        console.warn("Commands: players, save, backup, restart, kick P1, ban SteamID64, unban SteamID64"),
      );
  });
  console.log(
    `“${config.name}” listening on :${server.port} · ${config.visibility} · max. ${config.maxPlayers} players · mode ${config.gameMode}`,
  );
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    cli.close();
    await server.close();
    process.exit(0);
  };
  cli.on("SIGINT", shutdown);
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (err) {
  if (err instanceof ServerConfigError) {
    console.error(err.message);
  } else if ((err as NodeJS.ErrnoException).code === "ENOENT") {
    console.error(`File not found: ${(err as NodeJS.ErrnoException).path}`);
  } else {
    console.error(err);
  }
  process.exit(1);
}
