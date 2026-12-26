import { buildApp } from "./app.js";

const port = Number(process.env.PLATFORM_PORT ?? 3000);
const app = await buildApp({ logger: true });

try {
  await app.listen({ port, host: process.env.STEAM_SIMULATOR_ID ? "127.0.0.1" : "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
