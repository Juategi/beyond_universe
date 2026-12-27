# Architecture

Summary of the current architecture. The full design and the phases are in [PLAN.md](PLAN.md); the reasoned decisions, in [adr/](adr/).

> The current playable version is **phase 13**, which adds the proposals board to the phase 12 scene. The map also includes the subsystems from earlier phases, isolated from the movement scene.

## Pieces

```
apps/client            → web client (Vite + React). Babylon only through @universe/engine.
apps/desktop           → Electron, file-based library and private server as a Node child process.
apps/platform          → governance (Fastify): accounts (Steam only), proposals, votes, agent API, directory. Only in `workshop`, not deployed.
apps/dedicated-server  → self-hostable game server (CLI + server.yaml). Operated by the players.

packages/engine        → ECS, fixed-step scheduler, world format, Babylon rendering, Havok physics, character, camera, input.
packages/plugin-sdk    → API for plugin authors: definePlugin, component, capabilities, manifest, core types.
packages/plugin-runtime→ plugin host (sandbox per worker, command validation, budgets, lockfile).
packages/plugin-tools  → `universe-plugin build` CLI: validates plugin.json, bundles and computes the integrity hash.
packages/protocol      → protocol version and server.yaml schema.
packages/shared        → universe version, semver compatibility, common schemas.
packages/contrib       → check of the pull request text and path rules by category. The platform manages Git and Docker.
```

worlds/ → @universe/worlds package with the seed worlds (genesis.world.json).
plugins/jump-pads → example plugin (jump pads). Guide for authors: [PLUGINS.md](PLUGINS.md).
gamemodes/checkpoint-race → example Game Mode (race through rings); played in worlds/circuit.world.json.

Dependency graph:

```
client ─► engine ─► @babylonjs/core, havok, loaders, materials
client ─► plugin-runtime ─► engine, plugin-sdk, shared
client ─► worlds, plugins/jump-pads, gamemodes/checkpoint-race (bundle + manifest)
plugins/*, gamemodes/* ─► plugin-sdk (and plugin-tools to build)
platform ─► shared, contrib, plugin-sdk
dedicated-server ─► engine, plugin-runtime, plugin-sdk, protocol, shared, Colyseus, isolated-vm
client ─► protocol, @colyseus/sdk
platform ─► protocol
contrib (no internal dependencies)
```

## Engine (`packages/engine`)

```
           ┌────────────────── Scheduler ──────────────────┐
frame(dt): │ pre: LocalInputSystem (keyboard + camera yaw) │
           │ fixed ×N (1/60 s): plugins:apply → CharacterSystem → PhysicsSystem → plugins:dispatch
           │ frame: FollowCamera → RenderBridge            │
           └───────────────────────────────────────────────┘
World (ECS) ──onAdded/onRemoved──► RenderBridge ──► Babylon meshes
             ◄── Transform of dynamic bodies ── PhysicsSystem ──► PhysicsPort (HavokPhysics)
```

- **World**: numeric entities; data components validated with Zod (`defineComponent("namespace:Name", schema, { version })`); typed resources (`defineResource`); add and remove events; transient entities (players) that are not saved; orphan components that are preserved.
- **Core components**: `core:Transform`, `core:Name`, `core:Renderable` (box, sphere, cylinder, capsule, glTF model; standard, grid or wireframe material), `core:PhysicsBody` (static, dynamic, animated), `core:CharacterController`, `core:PlayerControlled`, `core:SpawnPoint`.
- **Scheduler**: `pre`, `fixed` and `frame` phases, with reference orders (`SystemOrder`). The simulation runs at a fixed step of 1/60 s with at most 5 ticks per frame. The scheduler advances the physics, not `scene.render()`, so that client and server simulate the same way.
- **World format** (`universe.world` v1): metadata, `settings` (gravity, sky, lights, killZ), plugins, Game Mode and entities with `{ v, data }` per component. On load, anything unknown or from another version is kept as an orphan and written back intact on save.
- **Input**: `PlayerInput` contains abstract actions (`move`, `jump`, `sprint`, `yaw`), not keys. It is what will travel to the server in multiplayer. The keyboard uses `KeyboardEvent.code`, so it works the same with any keyboard layout.
- **Assets**: glTF and GLB with `@babylonjs/loaders`. Only paths relative to the assets folder or `data:` URIs are allowed (`isAllowedAssetUrl`), so a world cannot make requests to arbitrary domains.
- **Node**: `@universe/engine/node` exports `loadHavokForNode()` and `FileBackend` for tests, CI and the dedicated server.
- **Lightweight entry point**: `@universe/engine/storage` exports `WorldStore`, the backends and `parseWorldDocument` without Babylon or Havok. The client menu uses it.
- **Migrations**: `defineComponent(..., { version, migrations: { [n]: v_n → v_n+1 } })`. On load, old data is migrated in memory; if a step is missing or the version is newer, the component becomes an orphan. The document format has its own chain (`upgradeWorldDocument`), and a document with a newer format is rejected with a clear message.
- **World store** (`WorldStore`): immutable revisions (each save creates a new one and the last 20 are kept) on top of a key-value backend: `MemoryBackend`, `IndexedDBBackend` (browser) and `FileBackend` (Node, atomic writes). The dedicated server uses SQLite with rotating backups.
- **Editor** (`Editor`): select, place (cube, sphere, cylinder, capsule, spawn point), move, rotate and scale with gizmos, duplicate, delete and edit components. All with undo/redo (`EditHistory`, snapshots per entity) and tracking of unsaved changes. The editor only modifies the ECS: rendering and physics rebuild themselves (replacing `Transform` or `PhysicsBody` recreates the physics body).
- **Runtime modes**: `play` (simulation running, camera follows the player) and `edit` (simulation paused, free camera with WASD).

## Principles

1. Plugins never touch Babylon: they describe the world with data and the core translates it.
2. All world state is serializable.
3. Code (Git, releases) and data (worlds stored locally or on the player's server) are separate.
4. Neutral core: no game mechanics.
5. Votes don't bypass the technical validations.
6. The same code runs solo and on a server.
7. Accounts are Steam only ([ADR 0009](adr/0009-steam-only-accounts.md)): no registration of our own, user passwords or other providers.

## Infrastructure

| Piece                             | Who operates it                                                           |
| --------------------------------- | ------------------------------------------------------------------------- |
| Votes server (PostgreSQL + API)   | The project, from [its own repository](adr/0017-separate-votes-server.md) |
| Universe repository, CI, releases | The project                                                               |
| Public server directory           | The project (listing only, no game traffic)                               |
| Game servers and their worlds     | The players                                                               |

## Status by phase

### Phase 0 — Scaffolding ✅

Works:

- pnpm + Turborepo monorepo with strict TypeScript 6, ESLint (including the rule that prevents plugins from importing Babylon or Node), Prettier and Vitest.
- Client with WebGPU and fallback to WebGL2. If the browser offers neither, the UI says so.
- Visible main menu with the unimplemented sections **disabled and marked as pending**, with the phase in which they are implemented.
- Headless engine: `createHeadlessRenderer()` renders with `NullEngine` in tests.
- Platform: `GET /health` and OpenAPI at `/docs` (`/docs/json`).
- Dedicated server: `universe-server --config server.yaml` CLI that validates the configuration (with readable messages) and exposes `GET /health` and `GET /info` (without the password or account lists).
- Validated and tested schemas: `server.yaml`, plugin manifest, capabilities, permissions by plugin type and allowed paths by proposal category.
- `docker-compose` with PostgreSQL for the platform.

### Phase 1 — Engine core ✅

Works:

- ECS with validated components, queries, events, resources, transient entities and orphans.
- Fixed-step scheduler with phases and order, and a limit on ticks per frame.
- `universe.world` v1 world format (lossless load and save) and `genesis` seed world: ground with a grid, spawn point, block, ramp, one dynamic box and four scale markers.
- Babylon rendering from data (primitives, glTF models, standard, grid and wireframe materials).
- Havok physics behind `PhysicsPort`: static, dynamic and animated bodies, with the step controlled by the engine.
- Character with `PhysicsCharacterController`: walking, running, jumping, air control, collision and sliding along walls, and return to the spawn point below `killZ`.
- Third-person camera (drag to orbit, wheel to zoom); "forward" is where the camera is looking.
- Action-based input with the keyboard (WASD or arrows, Space, Shift).
- Client: **PLAY** enters Genesis (ESC returns to the menu) with a HUD showing controls, backend, fps and tick. The engine is lazy-loaded when PLAY is pressed.
- Headless tests with `NullEngine` + Havok (26 in the engine):
  - 600 ticks: the character lands and the box falls and comes to rest.
  - Walking and running in the view direction.
  - Jumping and landing.
  - Collision with the block.
  - Return to the spawn point below `killZ`.
  - Saving without players.
  - Loading glTF.
  - Asset URL policy.

Verification: it has been checked in the integrated development browser that PLAY loads the engine and the Havok WASM and that, with no GPU available, it shows the error in a controlled way. The phase 11 graphics tests cover rendering on desktop.

### Phase 2 — Editable worlds and local persistence ✅

Works:

- **EDIT** mode (Tab) with the simulation paused and a free camera (WASD, drag to orbit, wheel to zoom).
- Palette for adding objects, gizmos to move, rotate and scale (keys 1/2/3), and click selection with an outline box.
- Inspector: name, transform (rotation in degrees), shape and size, color, style, visibility, physics (static, dynamic or animated; mass, friction and restitution; add or remove) and spawn point label. Invalid values are rejected without touching the world.
- Shortcuts: undo and redo (buttons and Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z), duplicate (Ctrl+D), delete (Del) and center (F).
- Save (Ctrl+S) to IndexedDB as a new revision, with an unsaved changes indicator and a warning when closing the tab or leaving with changes.
- Revision history with the option to load any of them. Reset to the original Genesis without deleting the history.
- Exporting and importing `.world` files. Imported content is validated and errors are explained in English. Components from missing plugins are preserved.
- Notice on load if any components were migrated or preserved unused.
- Component and format migrations with tests.
- `?renderer=null`: the client uses `NullEngine` to test the interface without a GPU. In development, `window.__universe` exposes `runtime` and `editor` for debugging.
- Tests (85 in total, 59 in the engine):
  - Store tested against all three backends.
  - Editor: placing, deleting, undo and redo, duplicating, validation, unsaved changes and the edit mode pause.
  - Physics is rebuilt when an object is moved: the player collides with the block in its new position.
  - Round trip: edit, save, reload and get an identical world.

Verification in the integrated browser (with `?renderer=null`, because there is no GPU):

- Placing, editing the size, undoing, redoing, duplicating, deleting and saving.
- Saved content persists after a reload.
- History, Reset and import (valid and invalid).

Phase 11 verified click selection, vertical movement with the gizmo and undo.

Pending (by phase): sandbox and example plugin (3); Game Modes (4); working menu (5); database, proposals and votes (6); git and CI (7); agent API (8); real multiplayer with Colyseus, SQLite and directory (9); Electron (10).

Known limitations:

- The game chunk weighs ~2.6 MB (~630 kB gzip), almost all of it Babylon, plus the Havok WASM (~2 MB, ~670 kB gzip). They are only downloaded when PLAY is pressed; the menu doesn't load them. Reducing it with Babylon 9 `.pure` imports or with a single render backend is still pending.
- After a jump, the character rests up to 7 cm lower than when idle, within the contact margin of the Havok controller. It is invisible to the naked eye.
- Shadows arrived in phase 11. Post-processing is still pending.
- ~~For now there is a single local world slot ("genesis").~~ Resolved in Phase 5 with the world library.
- Saving in play mode also saves the simulation state (e.g. where the dynamic box ended up). The unsaved changes indicator only counts edits.

### Phase 3 — Plugin system ✅

Works:

- **SDK** (`@universe/plugin-sdk`): `definePlugin`, `component` (Zod), `defineSystem` with queries by name, prefabs for the editor, `PluginContext` (world, physics, input, log), `CapabilityError` and types for the core components.
- **Sandbox**: one Web Worker per plugin on the client and `worker_threads` in Node for tests. The code is a CommonJS bundle with a `require` that only resolves the SDK and Zod. Network, storage and workers are removed from the global scope.
- **Host** (`PluginHost`):
  - Parallel loading with an integrity hash.
  - Components in the plugin's namespace, with validated JSON schemas (safe subset).
  - Snapshot per tick with only the declared queries, and a batch of commands applied in the next tick.
  - Each command is validated against capabilities, entity ownership, schema, entity limit and range.
- **Watchdog**: infinite loop in `onTick` (1 s) or `onLoad` (3 s) → the plugin stops and the world continues. Per-tick budget continuously exceeded → warning and then deactivation. Continuous errors or invalid messages → deactivation.
- **Lockfile** in the world's `plugins` field: exact versions, updating to newer compatible ones with a notice. Whatever isn't loaded becomes an orphan.
- **`universe-plugin build`**: rejects imports from Node or packages, validates the manifest and writes `dist/meta.json` with the integrity hash.
- **`jump-pads` plugin**: `jump-pads:JumpPad` component, "Jump pad" prefab and a system that launches characters and dynamic objects. None of its code is in the engine.
- Engine:
  - `Runtime.addVelocity` and `applyImpulse`; launched characters stay airborne while they rise.
  - `Editor.placePrefab` and `markUnsaved`.
  - `world.write:own` covers the entities created by the plugin and those that carry any of its components.
- Client:
  - Catalog of official plugins, and Genesis with a jump pad.
  - Plugin prefabs in the palette and forms generated from the schema in the inspector, with "Add plugin component" and visible orphan data.
  - **Plugins** dialog with status, capabilities, usage per tick, rejections and log, and enabling or removing plugins from the world without losing data.
- Tests (131 in total: 62 in the engine and 37 in the plugin runtime):
  - jump-pads end to end (worker + headless engine).
  - Denied capabilities, both in the SDK and with forged commands sent by hand.
  - `world.write:own` versus `world.write:any`.
  - Infinite loop in `onTick` and `onLoad`, budget, errors, integrity, forbidden imports and unsupported schemas.
  - SDK types in sync with the engine, and the build CLI.

Verification in the integrated browser (`?renderer=null`):

- jump-pads loads in a real Web Worker and launches the player up to ~6 m, at ~0.005 ms per tick.
- Placing the prefab and editing the force from the generated form.
- Removing the plugin from the world: the jump pad data is preserved as orphans. Enabling it again: they work with the edited values.

Pending:

- CSP for the plugin workers and plugins from third-party servers (9).
- Migrations for plugin components.
- `physics.query`, `storage.world` and `net.broadcast` capabilities (9). They can be declared, but have no API yet. `ui.hud`, `ui.panel` and `players.read` were implemented in Phase 4.
- Community plugins (7).

Known limitations:

- The game chunk weighs ~2.9 MB (previously 2.6 MB; it now includes the plugin host and the catalog) and the plugin worker, ~400 kB (almost all of it Zod). The worker is downloaded once and reused for each plugin. The Vite size warning is set at 3 MB.
- Changing a world's plugins reloads it: changes are kept, but the undo history starts from zero and the player returns to the spawn point.

More details and sandbox limits in [ADR 0007](adr/0007-plugin-sandbox.md).

### Phase 4 — Game Modes ✅

Works:

- **Game Mode contract** (`defineGameMode`):
  - Rules with a Zod schema, saved in the world's `rules` field.
  - Match life cycle: `onStart`, `onPlayerJoin` and `onPlayerLeave`, `checkVictory` (after the systems, on every tick) and `onEnd`.
  - The host only loads the Game Mode chosen by the world (`gameMode`), and only accepts one valid result from it, a single time.
  - `host.match`: `none`, `running`, `ended` or `failed`.
- **Declarative UI**:
  - `ctx.ui.setHud` and `setScreen`, with `text`, `timer`, `progress`, `button`, `list` and `stack` nodes.
  - The host validates the schema and limits, and the client draws it without any HTML from the plugin.
  - The client animates the stopwatch from ticks.
  - Buttons go back to the plugin (`onUiAction`), and only actions the plugin is currently showing are accepted.
- **`players.read`**: player list and join and leave notifications.
- **`checkpoint-race` Game Mode**:
  - `Checkpoint` component (order and radius) and "Checkpoint ring" prefab.
  - Countdown with the player held at the start.
  - Rings in order and laps, with a floating marker over the next ring.
  - HUD with ring and stopwatch, optional time limit, and victory with time and splits.
  - The race logic is a pure function with tests.
- **`circuit` seed world**: four rings; the third is on a high platform that can only be reached with the jump pad (jump-pads).
- Engine:
  - `torus` shape in `core:Renderable`.
  - `rules` field in the world document (additive, with a default value; the format stays at v1).
- Client:
  - PLAY offers **FREE MODE** (Genesis) and **RACE** (Circuit); SERVER is still pending (Phase 9). Each world has its own local slot.
  - Plugin HUD.
  - Final screen with result, time and splits, and "Play again", "Keep exploring" and "Menu" buttons.
  - In **Plugins**: game mode selector (free or Game Mode) and a rules form generated from the schema.
- Tests (154 in total: 64 in the engine, 50 in the plugin runtime and 6 in checkpoint-race):
  - Complete match life cycle, and default and invalid rules.
  - Game Mode that was not chosen.
  - UI buttons, and UI without the capability, malformed or too large.
  - Results from something that isn't the Game Mode.
  - End-to-end race in Circuit: countdown, ring order, victory with time and splits, and time running out.
  - Physical route from the jump pad to the high platform.

Verification in the integrated browser (`?renderer=null`):

- PLAY → RACE loads Circuit with both plugins in workers.
- Countdown; going through the rings gives "VICTORY!" with time and splits, and the HUD ends at "Finish".
- "Play again" starts a new match.
- Applying a 2 s time limit ends in "MATCH OVER".
- Switching to free mode preserves the rings as orphan data, and going back to the race recovers them.

Phase 11 checks the look of the rings and passing through the first one with the keyboard. The jump pad route is tested with real physics in the tests.

Pending:

- Screens with text input and UI positions chosen by the plugin.
- Real multiplayer matches (9).
- ~~World selector and SETTINGS (5).~~ Done in Phase 5.

More details in [ADR 0008](adr/0008-game-modes-and-declarative-ui.md).

### Phase 5 — Interface shell ✅

Works:

- **Main menu** with PLAY and SETTINGS active. COMMUNITY (Phase 6) and CONTRIBUTE (Phase 8) are disabled, with their phase and a strip of construction tape.
- **Navigation**: breadcrumb trail under the title, and Escape goes back in the menus.
- **PLAY** has three options: **LOCAL WORLDS**, and **CONNECT TO SERVER** and **BROWSE SERVERS**, the latter two marked as pending (Phase 9).
- **Local worlds** (`WorldLibrary`, [ADR 0010](adr/0010-local-world-library.md)):
  - The list combines the saved worlds with the seed worlds not saved yet.
  - Create from a template, rename, duplicate, export and import `.world` (always as a new world).
  - Trash with restore and "Delete forever" with confirmation.
  - Each change creates a revision; none overwrites.
  - Leaving a world returns to the list.
  - An imported world has no original version: "Reset" is disabled.
- **SETTINGS** (`localStorage`, validated with Zod; a corrupted value goes back to its default without losing the rest):
  - Graphics: automatic rendering (WebGPU or WebGL2) or forced WebGL2, resolution at 100, 75 or 50% and showing or hiding FPS.
  - Camera: sensitivity (`FollowCamera.setControls`) and inverting the vertical axis.
  - List of controls.
  - Changing the keys and audio are marked as pending.
- **Engine**: `@universe/engine/storage` entry point (without Babylon) and `FollowCamera.setControls`.
- **Repository**: `.gitattributes` sets line endings to LF. Without it, Git on Windows converted them to CRLF and `pnpm check` failed in Prettier.
- **Tests**: 185 unit tests (69 in the engine and 26 in the client: library, settings and menus) and 8 e2e with Playwright (`pnpm e2e`):
  - They go through the whole menu and check what is pending.
  - Create, rename, duplicate, trash, restore and delete, surviving a reload.
  - Import valid and invalid files.
  - Play, save and return to the list.
  - Reset.
  - Settings are saved and applied.

Verification in the integrated browser (`?renderer=null`): creating, playing, saving, trash, restoring and SETTINGS, with no console errors.

Pending:

- Key rebinding and audio.
- The e2e tests are not part of `pnpm check`: they need Chromium (`pnpm --filter @universe/client e2e:install`). The workflow has run them separately since Phase 7.

### Phase 6 — Governance and COMMUNITY

- Fastify publishes the contract at `/docs/json`. Drizzle applies the PostgreSQL migrations and runs the parameterized queries. PGlite makes it possible to run the same tests with an ephemeral database.
- The web identity is checked through Steam OpenID. The session cookie, the Ed25519 game token and the agent credentials have independent uses. The simulator only works locally and is rejected in production.
- COMMUNITY includes proposals, filters, approval history, changes, permissions and results. There is a single vote per SteamID and proposal. The policy is read when voting opens and kept when it closes. [ADR 0011](adr/0011-governance-and-publishing.md) describes the private profile policy and the architecture review.

### Phase 7 — Git, CI and local publishing

- The repository service uses an independent bare Git repository, proposal branches, restricted paths, a temporary clone per operation and a revision check. For new plugins it generates the package and updates the lockfile. The client discovers the compiled bundles and the new seeds.
- CI runs the checks and the build in separate containers, without network and with limited resources. The client can open a signed preview at an independent local origin with `pnpm preview:package`.
- After approval, a maintainer starts the rebase and a second validation before publishing main, the tag and the signed package. The platform does not publish to the development remote. [Setup and testing guide](AGENT_API.md).

### Phase 8 — CONTRIBUTE and agents

- CONTRIBUTE offers drafts, tracking, and granting and revoking permissions. The permissions distinguish between creating, writing, rerunning tests and requesting integration. Actions keep the owner and the agent identifier.
- [REST and MCP over stdio](AGENT_API.md) allow agents to read the code and documentation of the publishing repository. The [example](../examples/agent-demo/index.mjs) adds a beacon prefab with a test and gets a preview.
- Access with a real Steam account and the GitHub workflow are pending external validation.

### Phase 9 — Dedicated server and multiplayer

- [ADR 0012](adr/0012-self-hosted-server.md). One Colyseus room per world and process with NullEngine, Havok and one V8 isolate per plugin. The host validates the commands and routes the race HUD to the corresponding player.
- PLAY supports an address, a code and browsing the directory. After the permissions are reviewed, the client requests a reservation and sends actions. It interpolates the replicas and predicts its own horizontal movement. The local editor is kept separate.
- The platform issues Ed25519 identities bound to the server origin. Operators manage directory keys with Steam. A challenge verifies that the server responds before including it in the listing for 60 seconds.
- SQLite stores revisions, backups and bans. [Hosting guide](SELF_HOSTING.md) with CLI, Docker, admin commands and restore.
- Two Chromium contexts played in the same Circuit room with simulated Steam.

### Phase 10 — Desktop

- [ADR 0013](adr/0013-desktop.md). Electron loads the compiled client and offers a limited bridge to the local frame. The library uses WorldStore on files with atomic revisions.
- PLAY → HOST GAME opens a private room on loopback or on a local network IPv4 address. The dedicated server runs the plugins in a separate Node process. Multiplayer copies are identified by the hash of the source document and persist in SQLite.
- The host and another Chromium client joined Circuit with a password. The test verifies both players, the shutdown and that the single-player world is preserved.
- The [desktop guide](DESKTOP.md) covers the package for Windows x64 and Steam OpenID with a configured platform. The App ID, tickets, the Steam browser and Steam Datagram Relay are still pending.

### Phase 11 — Lighting, shadows and materials

- [ADR 0014](adr/0014-visual-environment.md) describes the separation between visual preferences and world data. Locally and over the network, the client applies the shadow, sky and fog settings when it creates the runtime.
- `babylon/environment.ts` coordinates the ambient light, the sunlight and the backlight. `sky.ts` generates a deterministic panorama. `RenderBridge` registers the objects that cast shadows and `MaterialCache` shares the textures for panels, grids and cylinders.
- The camera keeps its orbit while moving. The editor registers the Babylon ray intersection module to select meshes with the pointer.
- In this phase the graphics tests covered editing in Genesis and the Circuit race. The playable scene and the graphics tests changed in phase 12.

### Phase 12 — Human character and movement

- `main.tsx` loads `Player.tsx` on web and desktop. Only the separate `workshop` build loads `App.tsx` for regression. [ADR 0015](adr/0015-character.md).
- `game/movement.ts` creates the surface and the spawn point in memory. The transient character gets the embedded `human.glb` model and a physics controller. The editor is not mounted and the library is not opened. There are no plugins, screens, services or audio in this scene.
- At 60 Hz, `Movement` applies acceleration, braking and turning to the actions. Havok resolves the movement. `LocomotionAnimator` blends the skeleton tracks per joint and synchronizes the two jumps with takeoff, flight and landing.
- The executable loads `apps/desktop/src/player.ts` with a separate profile, without a native bridge and with the audio muted. `pnpm desktop:graphics` captures walking, running and the jumps in automatic mode and WebGL2.

### Phase 13 — Proposals through pull requests

- [ADR 0016](adr/0016-proposals-by-pull-request.md). Open pull requests to `main` are the proposals. `vanilla` keeps the original game.
- `packages/shared/src/pulls.ts` reads GitHub and summarizes the description and the CI. The game uses it when the votes server does not respond, and it describes the responses expected from that server.
- The votes server is in `Juategi/beyond_universe_votes` ([ADR 0017](adr/0017-separate-votes-server.md)). It stores one vote per Steam account and proposal, along with the commit voted on, and also serves the web game.
- `Player.tsx` loads `proposals/Proposals.tsx` when P is pressed. While it is open, the character receives no actions.
- On desktop, `remote.ts` forwards `/api` to the votes server and opens the Steam sign-in. The game and the workshop application share it. Permissions are limited to writing text to the clipboard.
