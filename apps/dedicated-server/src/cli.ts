#!/usr/bin/env node
import { parseArgs } from "node:util";
import { isCompatible, UNIVERSE_VERSION } from "@universe/shared";
import { loadServerConfig, ServerConfigError } from "./config.js";
import { startServer } from "./server.js";

const { values } = parseArgs({
  options: {
    config: { type: "string", short: "c", default: "server.yaml" },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  console.log("Uso: universe-server --config server.yaml");
  process.exit(0);
}

try {
  const config = await loadServerConfig(values.config);
  if (!isCompatible(config.universeVersion, UNIVERSE_VERSION)) {
    console.warn(
      `Aviso: el servidor es ${UNIVERSE_VERSION} y la configuración pide universeVersion ${config.universeVersion}.`,
    );
  }
  const server = await startServer(config);
  console.log(
    `«${config.name}» escuchando en :${server.port} · ${config.visibility} · máx. ${config.maxPlayers} jugadores · modo ${config.gameMode}`,
  );
  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (err) {
  if (err instanceof ServerConfigError) {
    console.error(err.message);
  } else if ((err as NodeJS.ErrnoException).code === "ENOENT") {
    console.error(`No se encuentra el archivo de configuración: ${values.config}`);
  } else {
    console.error(err);
  }
  process.exit(1);
}
