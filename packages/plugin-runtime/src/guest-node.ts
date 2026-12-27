/** Entry point of the guest inside a Node `worker_threads` worker. */
import { parentPort } from "node:worker_threads";
import { startGuest } from "./guest.js";
import type { HostMessage } from "./protocol.js";

const port = parentPort;
if (!port) throw new Error("guest-node must run inside a worker");
startGuest({
  post: (message) => port.postMessage(message),
  onMessage: (handler) => port.on("message", (m: HostMessage) => handler(m)),
});
