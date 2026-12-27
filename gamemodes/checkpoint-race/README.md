# checkpoint-race

Example Game Mode: a race through checkpoint rings.

- **Component** `checkpoint-race:Checkpoint`: `order` (rings are passed from lowest to highest; the last one is the finish) and `radius`.
- **Prefab** "Checkpoint ring": vertical torus with the component.
- **Rules** (the world's `rules`): `laps`, `countdown` (s) and `timeLimit` (s, 0 = no limit).
- **Match**: countdown with the player held at the start, timer in the HUD, marker above the next ring, victory with time and splits, or defeat if time runs out.
- **Capabilities**: `world.read`, `world.write:any` (to hold the player; Game Modes only), `players.read` and `ui.hud`.

The race logic (`src/race.ts`) is pure and has its own tests. The end-to-end test with the `circuit` world is in `packages/plugin-runtime/src/__tests__/checkpoint-race.test.ts`.
