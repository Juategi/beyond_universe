/** Punto de entrada del guest dentro de un `worker_threads` de Node. */
import { parentPort } from "node:worker_threads";
import { startGuest } from "./guest.js";
import type { HostMessage } from "./protocol.js";

const port = parentPort;
if (!port) throw new Error("guest-node debe ejecutarse dentro de un worker");
startGuest({
  post: (message) => port.postMessage(message),
  onMessage: (handler) => port.on("message", (m: HostMessage) => handler(m)),
});
