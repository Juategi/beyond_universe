import { parseWorldDocument } from "@universe/engine/storage";
import { childRequest, serverConfigSchema } from "@universe/protocol";
import { UNIVERSE_VERSION } from "@universe/shared";
import { startServer, type RunningServer } from "./server.js";

// Child process of the desktop app. Passwords never travel in arguments.
let starting: Promise<RunningServer> | undefined;
let stopping = false;
async function close() {
  if (stopping) return;
  stopping = true;
  try {
    await (await starting)?.close();
    process.exit(0);
  } catch {
    process.exit(1);
  }
}
process.on("disconnect", () => void close());
process.on("SIGTERM", () => void close());
process.on("message", (raw: unknown) => {
  const request = childRequest.safeParse(raw);
  if (!request.success || request.data.type === "stop") return void close();
  if (starting || stopping) return;
  const { settings, document, directory } = request.data;
  starting = (async () => {
    const initialWorld = parseWorldDocument(document);
    const config = serverConfigSchema.parse({
      name: settings.name,
      port: settings.port,
      maxPlayers: settings.maxPlayers,
      password: settings.password,
      world: settings.world,
      gameMode: initialWorld.gameMode,
      visibility: "private",
      auth: "none",
      universeVersion: UNIVERSE_VERSION,
    });
    return startServer(config, { initialWorld, dir: directory, bind: settings.bind });
  })();
  void starting.then(
    (server) => {
      if (process.connected && !stopping) process.send?.({ type: "ready", port: server.port });
    },
    (error: unknown) => {
      const code = (error as NodeJS.ErrnoException)?.code;
      const message =
        code === "EADDRINUSE"
          ? "The port is in use. Try another one or choose the automatic port."
          : code === "EADDRNOTAVAIL"
            ? "That address is no longer available."
            : code === "ERR_SQLITE_ERROR"
              ? "Could not open the database or create the backup. Check the path and write permissions."
              : "Could not open the room. Check the world and its plugin versions.";
      if (process.connected) process.send?.({ type: "error", message }, () => process.exit(1));
      else process.exit(1);
    },
  );
});
