# How to write a plugin

A plugin adds mechanics or content to the universe without touching the engine. It runs isolated in its own worker: it does not see Babylon, the DOM or the network. It reads the world through queries and modifies it through commands that the engine validates. The complete example is [`plugins/jump-pads`](../plugins/jump-pads).

## Structure

```
plugins/<id>/
├─ plugin.json      # manifest
├─ package.json     # "build": "universe-plugin build"
├─ tsconfig.json
├─ src/index.ts     # export default definePlugin({...})
└─ src/*.test.ts    # tests of the pure logic
```

The folder has the same name as the plugin's `id`.

## Manifest (`plugin.json`)

```json
{
  "id": "jump-pads",
  "version": "1.0.0",
  "kind": "system",
  "engine": "^0.1.0",
  "entry": "dist/index.js",
  "runsOn": ["client", "server"],
  "permissions": ["world.read", "physics.impulse"],
  "limits": { "tickBudgetMs": 1, "maxEntities": 0, "memoryMb": 32 },
  "components": ["jump-pads:JumpPad"]
}
```

- `kind`: `content`, `system` or `gamemode`.
- `permissions`: only the ones you need (see table). `world.write:any` is only granted to Game Modes.
- `limits.tickBudgetMs`: if your systems continuously take longer, the plugin gets a warning and is then disabled.
- `limits.maxEntities`: how many entities the plugin can create (0 if it creates none).
- `components`: all the components the code defines, always with the `<id>:` prefix.

## Capabilities

| Capability           | API                                                                                                                                              | Status      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| `world.read`         | Queries return any entity (without it, only your own)                                                                                            | Implemented |
| `world.write:own`    | `ctx.world.create / set / remove / destroy` on entities created by the plugin; `set / remove` also on those that carry a component of the plugin | Implemented |
| `world.write:any`    | The same on any entity (Game Modes only)                                                                                                         | Implemented |
| `physics.impulse`    | `ctx.physics.addVelocity`, `ctx.physics.impulse`                                                                                                 | Implemented |
| `input.read`         | `ctx.input.get(playerId)`                                                                                                                        | Implemented |
| `physics.query`      | Raycasts                                                                                                                                         | Pending     |
| `ui.hud`, `ui.panel` | `ctx.ui.setHud(node, playerId?)`, `ctx.ui.setScreen(node)` (declarative UI)                                                                      | Implemented |
| `storage.world`      | Persistent plugin data                                                                                                                           | Pending     |
| `players.read`       | `ctx.players.list()` and join and leave notifications in Game Modes                                                                              | Implemented |
| `net.broadcast`      | `ctx.net.broadcast("Start")` shows a text notice to all players. Up to 200 characters and one notice per second per plugin.                      | Implemented |

## Code

```ts
import { CORE, component, definePlugin, defineSystem, z, type TransformData } from "@universe/plugin-sdk";

const Spinner = component(
  z.object({ speed: z.number().min(0).max(10).default(1).meta({ title: "Speed (rad/s)" }) }),
);

export default definePlugin({
  components: { Spinner }, // → "my-plugin:Spinner"
  prefabs: {
    spinner: {
      label: "Spinning top",
      components: {
        [CORE.Renderable]: { shape: { kind: "box", size: [1, 1, 1] } },
        "my-plugin:Spinner": { speed: 2 },
      },
    },
  },
  systems: [
    defineSystem({
      name: "spin",
      queries: { spinners: ["my-plugin:Spinner", CORE.Transform] },
      onTick(ctx, { spinners }, dt) {
        for (const e of spinners) {
          const t = e.get<TransformData>(CORE.Transform)!;
          // ...computes the new rotation and sends it as a command. With world.write:own this is allowed
          // because the entity carries a component of the plugin (my-plugin:Spinner).
          ctx.world.set(e.id, CORE.Transform, { ...t });
        }
      },
    }),
  ],
});
```

This example needs `world.read` and `world.write:own` in `permissions`.

Rules:

- You can only import `@universe/plugin-sdk` and your own code. The build fails with any other import (Node, Babylon, npm packages).
- Components are JSON data: declare the schema with simple types (objects, numbers, strings, enums, booleans, lists and tuples) and use `.default()`, `.min()`, `.max()` and `.meta({ title, description })`. The editor generates the form from the schema. `regex`, unions and transforms are not supported.
- `onTick` receives a **copy** of the state at that tick. Your commands are applied at the start of the next tick, after the engine validates them. If any is rejected, you will see it as a warning in the plugin's log.
- Entities created by a plugin receive a negative provisional id, which is valid in your own commands. `ctx.world.resolve(ref)` returns the final id from the next tick onwards. They are not saved with the world.
- In `onLoad` there is no world yet: do not write to it from there.
- The core data types (`TransformData`, `RenderableData`, `PhysicsBodyData`…) and their names (`CORE.Transform`…) are in the SDK. A test checks that they match the engine.

## Interface (declarative UI)

A plugin does not draw: it describes what it wants to show and the client renders it with its own components (there is never any plugin HTML).

```ts
import { ui } from "@universe/plugin-sdk";

ctx.ui.setHud(ui.row(ui.text("Ring 2/4", "accent"), ui.timer(startTick))); // ui.hud
ctx.ui.setScreen(ui.column(ui.text("Paused", "title"), ui.button("Continue", "resume"))); // ui.panel
```

- Nodes: `text` (variants `title`, `big`, `normal`, `muted`, `accent`), `timer` (counts from a tick; with `until` it stops), `progress`, `button`, `list` and `stack` (`row` or `column`).
- Limits: 5 levels, 128 nodes and 200 characters per text. Anything that does not comply is rejected and appears in the plugin's log.
- It is only sent when it changes. Use `timer` for stopwatches instead of sending the text on every tick.
- When a button is pressed, the plugin receives `onUiAction(ctx, action, playerId)` at the start of the next tick.

## Game Modes

A Game Mode is a plugin with `"kind": "gamemode"` in `plugin.json` and `defineGameMode` in the code. The complete example is [`gamemodes/checkpoint-race`](../gamemodes/checkpoint-race).

```ts
export default defineGameMode({
  rules: z.object({ laps: z.number().int().min(1).max(10).default(1).meta({ title: "Laps" }) }),
  components: { Checkpoint },
  systems: [race],
  onStart(ctx, rules) {
    /* first tick: the world already exists */
  },
  onPlayerJoin(ctx, player) {
    /* requires players.read */
  },
  checkVictory(ctx) {
    return finished ? { winners: [playerId], reason: "Finish reached", time, details } : null;
  },
  onEnd(ctx, result) {},
});
```

- The world chooses its Game Mode with `gameMode` and stores its rules in `rules`. In the editor: **Plugins → Game mode**, where the rules are also edited with a form generated from their schema.
- Only the Game Mode used by the world is loaded. If its rules are not valid, it is not loaded and the player sees the reason.
- `checkVictory` is called after the systems on every tick. The first result ends the match and the client shows the final screen ("Play again", "Keep exploring", "Menu"). An empty `winners` means nobody won.
- Game Modes can receive `world.write:any` (for example, to place the players at the start).
- Separate the match logic into pure functions and test it without a sandbox, like `gamemodes/checkpoint-race/src/race.test.ts`.

## Building and testing

```bash
pnpm --filter @universe/plugin-<id> build   # universe-plugin build → dist/index.js + dist/meta.json (sha256 hash)
pnpm --filter @universe/plugin-<id> test
```

Separate the pure logic (geometry, rules) into functions and test it without a sandbox, like `plugins/jump-pads/src/pads.test.ts`. For an end-to-end test with the headless engine and the plugin in a worker, follow the model of `packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.

## In the game

- The world's `plugins` field is its lockfile, with exact versions. In EDIT → **Plugins** you enable a plugin in the world or remove it. Removing it does not delete its data: it is kept as orphan components and works again when you enable the plugin.
- The plugin's prefabs appear in the editor palette and its components in the inspector (they can also be added to any object).
- The **Plugins** dialog shows the status (active, warning, disabled, stopped or failed to load), the capabilities, the usage per tick, the rejected commands and the log.
- In PLAY → **LOCAL WORLDS** you will find Genesis (free mode) and Circuit (race with `checkpoint-race`), and you can create new worlds from them.
- In multiplayer, plugins run on the server. The screen before joining shows versions, integrity hashes and capabilities. `ctx.ui.setHud(node, playerId)` lets each player see their own scoreboard. See the [operator's guide](SELF_HOSTING.md).
