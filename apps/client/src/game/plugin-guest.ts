/// <reference lib="webworker" />
/**
 * A plugin's Web Worker: one worker per plugin, with no DOM, no Babylon and no access to the engine. It only
 * talks to the host through messages (see @universe/plugin-runtime).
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
