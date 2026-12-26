/** Versión del motor; los plugins declaran el rango compatible en su manifiesto. */
export const ENGINE_VERSION = "0.1.0";

export * from "./ecs/index.js";
export * from "./components/core.js";
export * from "./world-format/document.js";
export * from "./input/actions.js";
export * from "./physics/port.js";
export * from "./physics/havok.js";
export * from "./babylon/assets.js";
export * from "./babylon/locomotion.js";
export * from "./babylon/render-bridge.js";
export * from "./systems/character.js";
export * from "./systems/camera.js";
export * from "./systems/local-input.js";
export * from "./systems/physics.js";
export * from "./storage/kv.js";
export * from "./storage/world-store.js";
export * from "./renderer.js";
export * from "./runtime.js";
export * from "./editor/history.js";
export * from "./editor/editor.js";
export * from "./math.js";
