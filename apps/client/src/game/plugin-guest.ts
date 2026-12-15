/// <reference lib="webworker" />
/**
 * Web Worker de un plugin: un worker por plugin, sin DOM, sin Babylon y sin acceso al motor.
 * Solo se comunica con el host por mensajes (ver @universe/plugin-runtime).
 */
import { startGuest } from "@universe/plugin-runtime/guest";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = scope.postMessage.bind(scope);
startGuest({
  post: (message) => post(message),
  onMessage: (handler) => {
    scope.onmessage = (event) => handler(event.data);
  },
});
