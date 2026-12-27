/**
 * Capabilities a plugin can request in its manifest.
 * There is no capability for external network, file system, DOM or eval.
 */
export const CAPABILITIES = {
  "world.read": "Query entities and components.",
  "world.write:own":
    "Create its own entities, and modify those or any that carry one of the plugin's components.",
  "world.write:any": "Modify any entity (Game Modes only, stricter review).",
  "physics.impulse": "Apply impulses to physics bodies.",
  "physics.query": "Run raycasts and overlap queries.",
  "input.read": "Read abstract input actions.",
  "ui.panel": "Declare interface panels.",
  "ui.hud": "Declare HUD elements.",
  "storage.world": "Persist its own data inside the world.",
  "net.broadcast": "Send events to the players in the room.",
  "players.read": "Read the list of connected players (no personal data).",
} as const;

export type Capability = keyof typeof CAPABILITIES;

export const CAPABILITY_IDS = Object.keys(CAPABILITIES) as [Capability, ...Capability[]];
