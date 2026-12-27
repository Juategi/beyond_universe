# AGENTS.md — The Universe project and how to work on it

Guide for AI agents (and people) who contribute to the universe. It explains what the project is, each of its parts and the working rules. Read all of it before changing anything. The current status and what is left to do are in [PROGRESS.md](PROGRESS.md).

> **English only.** English is the only language accepted in this repository: code, identifiers, comments, tests, interface, documentation, commits and pull requests. It does not matter which language you use to talk to your person. See rule 8 in [section 7](#7-non-negotiable-rules).

> **Phase 13 in force.** The web and desktop game opens `apps/client/src/Player.tsx` directly, with an animated human, a ground, a camera and the proposals board (P key). Everything else is added by the community through voted pull requests. If you are working on one of them, you may extend the game with what your person asks for, and only with that. Without that assignment, do not add mechanics, objects, menus or audio on your own initiative. See [CONTRIBUTING.md](CONTRIBUTING.md) and [ADR 0016](docs/adr/0016-proposals-by-pull-request.md).
>
> The following sections also describe the subsystems from earlier phases, kept for development and regression testing in `workshop`. They are not part of the game that opens. See [ADR 0015](docs/adr/0015-character.md).

## 1. What Universe is

Universe is a 3D video game whose purpose is for **players and their AI agents to build the game itself**. The engine provides a world, a character and tools. Mechanics, game modes and content are added by the community as **plugins** and **Game Modes**, through proposals that are voted on.

Ideas that guide the whole design:

- **Neutral engine.** The core has no combat, inventory, health or score. All of that is an extension.
- **Plugins never touch the graphics engine.** They describe the world with data (entities and components) and the core translates it to Babylon.js. That way they can be isolated in a sandbox, serialized, sent over the network and tested without a GPU.
- **All world state is serializable** (JSON validated with Zod).
- **The same code runs in single-player and on a server.** A single-player world is a "local server" without a network.
- **Self-hosted multiplayer.** Game servers are hosted by the players; the project does not operate game infrastructure.
- **Steam accounts only.** A person's identity is their SteamID64.
- **Nothing simulated without saying so.** Whatever does not work yet is marked as "pending" in the interface and in the documentation.

Technology: strict TypeScript in a pnpm + Turborepo monorepo; Babylon.js 9 (WebGPU with WebGL2 as a fallback) and Havok physics; React 19 + Vite for the interface; Fastify for the services; Zod for validation; Vitest for the tests.

Reference documents:

| Document                                     | Content                                                         |
| -------------------------------------------- | --------------------------------------------------------------- |
| [docs/PROMPT.md](docs/PROMPT.md)             | The project's original vision and requirements                  |
| [docs/PLAN.md](docs/PLAN.md)                 | The full plan: decisions, architecture and phases 0–12          |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The current architecture and what works in each phase           |
| [docs/PLUGINS.md](docs/PLUGINS.md)           | Guide to writing plugins and Game Modes                         |
| [docs/adr/](docs/adr/)                       | Reasoned decisions (ADR 0001–0017)                              |
| [PROGRESS.md](PROGRESS.md)                   | Current phase, what is done, what is pending, known limitations |

## 2. Who operates what

| Piece                                                      | Who operates it | Status                                         |
| ---------------------------------------------------------- | --------------- | ---------------------------------------------- |
| Votes server (Steam sign-in and votes on pull requests)    | The project     | In another repository (ADR 0017)               |
| Platform from phases 6–8 (proposals, agent API, directory) | The project     | Only in `workshop`, not deployed               |
| Repository, proposals and CI                               | The project     | GitHub pull requests (ADR 0016)                |
| Directory of public servers (just a listing)               | The project     | Authenticated heartbeat, expires in 60 seconds |
| Game servers and their worlds                              | The players     | Colyseus, Havok, isolated plugins and SQLite   |
| Single-player worlds                                       | The player      | IndexedDB on the web and files on desktop      |

The project's infrastructure cost does not grow with the number of players, only with the activity of the community.

## 3. Repository map

The last column belongs to the proposal flow of phases 6–8, which only remains in `workshop`. A pull request can touch any path it needs, and a maintainer reviews it before merging.

| Path                      | What it contains                                  | Can a proposal touch it?     |
| ------------------------- | ------------------------------------------------- | ---------------------------- |
| `apps/client`             | Game client (Vite + React + engine)               | Architecture proposals only  |
| `apps/platform`           | Governance API (Fastify)                          | Architecture proposals only  |
| `apps/desktop`            | Electron, file-based library and private rooms    | Architecture proposals only  |
| `apps/dedicated-server`   | Self-hostable game server (CLI)                   | Architecture proposals only  |
| `packages/engine`         | ECS, world format, render, physics, editor        | Architecture proposals only  |
| `packages/plugin-sdk`     | Public API for plugin authors                     | Architecture proposals only  |
| `packages/plugin-runtime` | Plugin host: sandbox, validation, Game Modes      | Architecture proposals only  |
| `packages/plugin-tools`   | `universe-plugin build` CLI                       | Architecture proposals only  |
| `packages/protocol`       | Network protocol and `server.yaml` schema         | Architecture proposals only  |
| `packages/shared`         | Universe version, semver, common schemas          | Architecture proposals only  |
| `packages/contrib`        | Path rules by proposal category                   | Architecture proposals only  |
| `plugins/<id>/`           | Content and system plugins                        | Yes, only its own folder     |
| `gamemodes/<id>/`         | Game Modes                                        | Yes, only its own folder     |
| `worlds/`                 | Seed worlds                                       | Content proposals            |
| `infra/`                  | `docker-compose` with PostgreSQL for the platform | Architecture proposals only  |
| `docs/`                   | Vision, plan, architecture, guides and ADRs       | Depends on what it documents |

The exact path rules are implemented in `packages/contrib/src/paths.ts` (`checkProposalPath`).

Dependency graph:

```
client ─► engine ─► @babylonjs/core, havok, loaders, materials
client ─► plugin-runtime ─► engine, plugin-sdk, shared
client ─► worlds, plugins/jump-pads, gamemodes/checkpoint-race (bundle + manifest)
plugins/*, gamemodes/* ─► plugin-sdk (and plugin-tools to build)
platform ─► shared, contrib, plugin-sdk
desktop ─► Electron, built client, engine/storage, engine/files, protocol, dedicated server
dedicated-server ─► engine, plugin-runtime, plugin-sdk, protocol, shared, Colyseus, isolated-vm
client ─► protocol, @colyseus/sdk
platform ─► protocol
contrib (no internal dependencies)
```

### The votes server is in another repository

It is called [`beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes), it is private and it belongs to the maintainer (ADR 0017). None of its code is here.

- **Where it is.** On the maintainer's computer, in the `beyond_universe_votes` folder, next to this repository's main folder. If it is missing, download it with `gh repo clone Juategi/beyond_universe_votes`. A working copy in `.claude/worktrees` does not have it alongside.
- **What it contains.** Steam sign-in, the votes, their database, the Docker composition that serves the web game and the votes, and the backups. Its `README.md` explains how to start, update and publish it.
- **When to touch it.** Only if the maintainer asks. It is expected to always stay the same. If you are working on a proposal you do not need it and will not have access, and the fake server is enough (`pnpm --filter @universe/client votes`).
- **If the `/api` format changes.** Update that server first (`src/github.ts` and `src/votes.ts`) and then this repository (`packages/shared/src/pulls.ts` and `apps/client/e2e/votes.mjs`). There, `pnpm test:local` checks that the game on `main` works with it.
- **Local deployment.** It serves the game from `main` at http://localhost:5170. It does not update by itself. To publish a change to the game, run `docker compose up -d --build --wait` there.

## 4. Each part in detail

### 4.1 `packages/engine` — the engine

The core of the game. It knows nothing about specific plugins or mechanics: only entities, components and systems.

- **ECS** (`src/ecs/`)
  - `World`: numeric entities with data components. Each component is validated with its Zod schema when it is added.
  - Queries (`query`), add and remove events (`onAdded`, `onRemoved`) and typed resources (`defineResource`).
  - **Transient entities** (the players' characters, whatever plugins create): they are not saved with the world.
  - **Orphan components**: the ones the engine cannot interpret (missing plugin, unknown version). They are kept intact and written back when saving.
  - `defineComponent("space:Name", schema, { version, migrations })`: each component has a version and step-by-step migrations (n → n+1).
- **Scheduler** (`src/ecs/scheduler.ts`)
  - Phases `pre` (once per frame: input), `fixed` (fixed step of 1/60 s: simulation) and `frame` (after the ticks: camera and render).
  - At most 5 ticks per frame. When paused (edit mode) there are no fixed ticks.
  - `SystemOrder` sets the reference order of the core systems.
- **Core components** (`src/components/core.ts`):
  - `core:Transform`: position, rotation (quaternion) and scale.
  - `core:Name`.
  - `core:Renderable`: shape (`box`, `sphere`, `cylinder`, `capsule`, `torus` or glTF `model`), material (`standard`, `grid`, `wireframe`) and visibility.
  - `core:PhysicsBody`: static, dynamic or animated.
  - `core:CharacterController`, `core:PlayerControlled` and `core:SpawnPoint`.
- **World format** (`src/world-format/document.ts`): `universe.world` v1 document.
  - Metadata, `settings` (gravity, sky, lights, `killZ`), `gameMode`, `rules` and `plugins`. The latter is the world's lockfile, with exact versions.
  - Entities with `{ v, data }` per component.
  - On load, whatever can be migrated is migrated and the rest stays as orphans. Errors are explained in readable messages.
- **Persistence** (`src/storage/`): `WorldStore` saves each version as an **immutable revision** (20 are kept) on top of a key-value backend: memory, IndexedDB (browser) or files with atomic writes (Node and desktop; `@universe/engine/node`). The `@universe/engine/storage` entry exports the store and `parseWorldDocument` without Babylon, for the client menu; a test prevents it from pulling in Babylon.
- **Render** (`src/babylon/`): `RenderBridge` creates and updates Babylon meshes from the components. glTF models are only allowed with relative paths or `data:` URIs (`isAllowedAssetUrl`).
- **Physics** (`src/physics/`): Havok behind the `PhysicsPort` interface.
  - The step is driven by the scheduler, not by `scene.render()`, so that client and server simulate the same way.
  - `addVelocity` and `applyImpulse` are used to launch characters and bodies.
- **Systems** (`src/systems/`):
  - `CharacterSystem`: character with `PhysicsCharacterController` (walk, run, jump, air control, return to the spawn point below `killZ`).
  - `PhysicsSystem`.
  - `FollowCamera`: third person in play, free camera in edit. `setControls` applies the sensitivity and vertical axis inversion chosen in SETTINGS.
  - `LocalInputSystem`.
- **Input** (`src/input/`): abstract actions (`move`, `jump`, `sprint`, `yaw`) in the `PlayerInputs` resource, never keys. This is what will travel to the server in multiplayer.
- **Runtime** (`src/runtime.ts`): ties all of the above together. `createRuntime({ renderer, havok, world, registry? })`, `spawnPlayer`, `setMode("play" | "edit")`, `step(n)` (tests and server), `start()` (browser loop) and `save()`.
- **Editor** (`src/editor/`): every edit goes through `Editor`, which provides validation and undo/redo (`place`, `placePrefab`, `update`, `remove`, `duplicate`, `removeComponent`, `undo`, `redo`), as well as gizmos and click selection.
- **Without a GPU**: `createHeadlessRenderer()` (Babylon `NullEngine`) and `loadHavokForNode()` make it possible to test scene logic in Node.

### 4.2 `packages/plugin-sdk` — the API for authors

The only thing a plugin can import.

- `definePlugin`, `component` (components with Zod), `defineSystem` (queries by name and `onTick`), prefabs for the editor.
- `defineGameMode` with `rules`, `onStart`, `onPlayerJoin` / `onPlayerLeave`, `checkVictory` and `onEnd`.
- `PluginContext` (`ctx`):
  - `world`: `create`, `set`, `remove`, `destroy`, `resolve`.
  - `physics`: `addVelocity`, `impulse`.
  - `input.get`, `players.list`.
  - `ui.setHud` / `ui.setScreen` and `net.broadcast` for room announcements.
  - `log` / `warn`, plus `tick`, `time` and `fixedDt`.
- Declarative UI (`ui.text`, `ui.timer`, `ui.progress`, `ui.button`, `ui.list`, `ui.row`, `ui.column`).
- `CAPABILITIES`, the `plugin.json` manifest schema (`pluginManifestSchema`), `CapabilityError`.
- Types and names of the core components (`CORE`, `TransformData`…). A test checks that they match the engine.
- Re-exports `z` (Zod).

### 4.3 `packages/plugin-runtime` — the plugin host

Runs plugins in isolation and decides which changes reach the world. Details in ADR 0007 and 0008.

- **Sandbox**: one Web Worker per plugin in the browser, `worker_threads` in Node for tests and `isolated-vm` on the dedicated server.
  - The plugin's code is a CommonJS bundle evaluated with a `require` that only resolves the SDK and Zod.
  - Network, storage and workers are removed from the global scope.
- **Protocol** (`protocol.ts`): messages validated with Zod.
  - On each tick, the host sends a snapshot with only the queries the plugin declared.
  - The plugin responds with a batch of commands, which is applied at the start of the next tick (one tick of latency).
- **Validation**: each command is checked against the granted capabilities, the ownership of the entity, the component schema, the entity limit and the range of the vectors. The UI and match results are also validated.
- **Watchdog**:
  - An infinite loop in `onTick` (1 s) or in `onLoad` (3 s) stops only that plugin.
  - Continuously exceeding the per-tick budget → warning and, later, deactivation.
  - Continuous errors or malformed messages → deactivation.
- **Component schemas**: the plugin sends JSON Schema and the host only accepts a safe subset (`schema.ts`), which it converts to Zod. The editor generates its forms from the same description.
- **Lockfile** (`resolve.ts`): `resolvePlugins` decides what to load from the world's `plugins` and the catalog. The integrity of the code is also verified (`sha256-…`).
- **Game Modes**: only the one chosen by the world is loaded, with its rules. `host.match` exposes the state of the match (`none`, `running`, `ended` or `failed`), and `host.ui()` and `host.uiAction()` connect it to the interface.
- Permissions by plugin type (`permissions.ts`): `world.write:any` is only granted to Game Modes.

### 4.4 `packages/plugin-tools` — `universe-plugin build`

JavaScript CLI that needs no compilation (it works before the monorepo is built).

- Validates `plugin.json` and that the folder is named after the `id`.
- Bundles `src/index.ts` with esbuild as CommonJS, with no imports other than the SDK and Zod. A Node or npm import makes the build fail.
- Limits the size of the bundle.
- Writes `dist/index.js` and `dist/meta.json` with the integrity hash.

### 4.5 `plugins/jump-pads` — example plugin

Pads that launch players and dynamic objects upward.

- `jump-pads:JumpPad` component (force and cooldown) and "Jump pad" prefab.
- Capabilities: `world.read` and `physics.impulse`.
- The geometry of the jump area is in `src/pads.ts`, with unit tests.
- There is not a single line of it in the engine.

### 4.6 `gamemodes/checkpoint-race` — example Game Mode

Race through checkpoint rings.

- `checkpoint-race:Checkpoint` component (order and radius) and "Checkpoint ring" prefab (vertical torus).
- Rules: laps, countdown and time limit.
- Match:
  - Countdown with the player held at the start (that is why it uses `world.write:any`, only available to Game Modes).
  - Marker over the next ring and HUD with a stopwatch.
  - Ends in victory with time and splits, or without a winner if time runs out.
- The race logic is a pure function (`src/race.ts`) with tests.

### 4.7 `worlds/` — seed worlds

- `genesis.world.json`: grid ground, spawn point, block, ramp, dynamic box, scale markers and a jump pad. It is the free mode.
- `circuit.world.json`: the `checkpoint-race` circuit. It has four rings; the third one is on a high platform that can only be reached with the jump pad (route tested with real physics).

### 4.8 `apps/client` — the client

Vite + React. The engine is only downloaded when entering a world.

- **Main menu** (`src/App.tsx`): PLAY, SETTINGS, COMMUNITY and CONTRIBUTE active. Escape goes back in the menus.
- **PLAY**: LOCAL WORLDS, CONNECT TO SERVER and BROWSE SERVERS. Versions, hashes and permissions are reviewed before entering.
- **Local worlds** (`src/menu/WorldsScreen.tsx`, `src/library/`, ADR 0010):
  - `WorldLibrary` combines the saved worlds with the seed worlds (`src/library/templates.ts`) that have not been saved yet.
  - Create from a template, rename, duplicate, export, import (always as a new world) and trash. Each change is a new revision.
  - Worlds are only deleted forever from the trash and with confirmation.
- **SETTINGS** (`src/settings.ts`, `src/menu/SettingsScreen.tsx`): rendering, resolution, shadows, sky, fog, FPS, sensitivity and camera inversion. They are saved in `localStorage` validated with Zod and applied when entering a world. Key rebinding and audio are pending.
- **Game screen** (`src/game/GameScreen.tsx`):
  - Tab switches between PLAY and EDIT.
  - Save (Ctrl+S) creates revisions in IndexedDB, or in files on desktop.
  - History, Export and Import (`.world`) and Reset.
  - Warning when leaving with unsaved changes.
- **Editor**: palette (primitives and plugin prefabs), gizmos, inspector (includes generated forms for plugin components and visible orphan data) and shortcuts.
- **Plugins** (`src/game/plugins.ts`, `PluginsDialog.tsx`):
  - Catalog of official plugins with their hash.
  - Enable or remove the world's plugins, choose the game mode and edit its rules.
  - Status, capabilities, usage and log of each plugin.
- **Plugin UI** (`PluginUi.tsx`): declarative HUD and screens, plus the end-of-match screen ("Play again", "Keep exploring", "Menu").
- **Proposals** (`src/proposals/`, ADR 0016), inside the game and without going through the menu:
  - `Proposals.tsx` shows the board of pull requests with one vote per person, and the tab to copy the prompt.
  - `board.ts` requests the data from the votes server and, if it does not respond, reads GitHub without votes. The server is in [`beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes) (ADR 0017). `e2e/votes.mjs` is a fake one for testing and development.
  - `agent-prompt.md` is the prompt for agents. A test checks that it matches the template and `check-pr.mjs`.
- **Debugging**:
  - `?renderer=null` uses `NullEngine` to test the interface without a GPU.
  - In development, `window.__universe` exposes `runtime`, `editor` and `host`.

### 4.9 `apps/platform` — the governance platform

Fastify with OpenAPI. It is only used in `workshop` and is not deployed. The board's votes do not go through here.

- Steam OpenID, HttpOnly session, Ed25519 identity, proposals, votes and agent tokens with permissions in PostgreSQL. `pnpm db:up` prepares the local database. Migrations are applied on startup.
- `/health`, `/docs`, `/docs/json`, REST routes under `/api` and a stdio MCP server. The public directory uses `/api/servers` and credentials the operator can revoke.
- To work on proposals read [docs/AGENT_API.md](docs/AGENT_API.md). Publishing uses an independent bare repository. Do not point `UNIVERSE_REPO` at the development directory.

### 4.10 `apps/dedicated-server` — the self-hostable server

- `universe-server --config server.yaml` CLI, with an example in `server.example.yaml`.
- Validates the configuration with readable messages and exposes `GET /health` and `GET /info` (never the password or the SteamID lists).
- One Colyseus room per process, authoritative simulation with Havok and plugins in `isolated-vm`. The network client receives data and a HUD per player. Saves to SQLite through `WorldStore`. See [SELF_HOSTING](docs/SELF_HOSTING.md) and [ADR 0012](docs/adr/0012-self-hosted-server.md).

### 4.11 `packages/protocol`, `packages/shared`, `packages/contrib`

- **protocol**: `PROTOCOL_VERSION` and `serverConfigSchema` (`server.yaml`).
  - `visibility`: `private`, `unlisted` or `public`.
  - `maxPlayers`, access `password` (it is not an account) and `plugins`.
  - `auth`: `steam` or `none` (`none` is not allowed on public servers).
  - `admins` and `whitelist` by SteamID64.
  - `toPublicServerInfo` never exposes private data.
- **shared**: `UNIVERSE_VERSION`, `parseVersion`, `isCompatible` (semver: same major, or same minor in 0.x) and the `/health` schema.
- **shared** also contains `pulls.ts`, with the GitHub repository, the reading of pull requests and the board format.
- **contrib**: `bin/check-pr.mjs` checks the title and description of a pull request. `checkProposalPath` decides which paths each proposal category can modify.
  - `content`: plugin assets and `worlds/`.
  - `mechanic` and `system`: their plugin.
  - `gamemode`: its Game Mode.
  - `architecture`: `packages/` and `apps/`.

### 4.12 `apps/desktop` — desktop application

- Electron loads the local client with a sandbox and a limited bridge. Library and server messages are validated in the main process. Keep remote navigation in windows without a preload.
- The library uses `@universe/engine/files` and `WorldStore`. HOST GAME opens an independent private copy in SQLite using the dedicated server in a Node child process. See [DESKTOP](docs/DESKTOP.md) and [ADR 0013](docs/adr/0013-desktop.md).

## 5. How it all fits together

**Loading a world in the client:**

1. The latest saved revision (or the seed) is read.
2. `resolvePlugins` decides which plugins to load based on the world's lockfile and the catalog. Among Game Modes, only the world's.
3. `PluginHost.load` starts one worker per plugin, verifies the hash, receives its components, prefabs, systems and rules, and validates them.
4. The core and plugin components are registered, and the `Runtime` is created. Whatever nobody understands stays as an orphan.
5. `host.attach(runtime)` adds three systems to the scheduler: the watchdog, "apply commands" and "send snapshot".

**One frame:**

```
pre:    LocalInputSystem · plugins:watchdog
fixed ×N (1/60 s):
        plugins:apply (commands from the previous tick) → CharacterSystem → PhysicsSystem → plugins:dispatch (snapshot)
frame:  FollowCamera → RenderBridge
```

## 6. Accounts and identity

Steam only (ADR 0009):

- **Identity**: the SteamID64. No sign-up of our own, user passwords, email or other providers.
- **Sign-in**: Steam OpenID 2.0 on web and desktop with a configured platform. Steamworks tickets are still pending the App ID.
- **Platform**: issues signed tokens with the SteamID as the subject, so that servers can validate offline.
- **Agents**: they have no account. A person creates tokens with scopes from their account, and agents never vote.
- **Without an account** you can play single-player and on private servers with `auth: none`.
- **Tests and local development**: they use a Steam simulator, forbidden in production.

## 7. Non-negotiable rules

1. **Plugins never import `@babylonjs/*` or Node modules.** Only `@universe/plugin-sdk`. ESLint and `universe-plugin build` block it.
2. **All world state is serializable** (JSON components validated with Zod).
3. **A plugin only requests the capabilities it needs** (`packages/plugin-sdk/src/capabilities.ts`).
4. **No simulated features without saying so.** If something is not implemented, it is marked as "pending" in the UI and in the documentation.
5. **Do not delete or overwrite world data.** Schema changes come with a migration.
6. **Every change comes with tests.** A proposal without tests does not pass validation.
7. **Accounts are Steam only** (SteamID64). Do not add your own sign-up, user passwords, email or other sign-in providers. See `docs/adr/0009-steam-only-accounts.md`.
8. **English is the only language accepted.** Write everything in English: code, identifiers, file names, comments, tests and their sample data, interface, error messages, documentation, commits and pull requests. If you find text in another language, translate it instead of extending it. The only exceptions are proper names and data that someone already saved, such as an old identifier that still has to be recognized.

## 8. Commands and environment

Requirements: Node.js ≥ 22.12 (22.13 or later for the server with SQLite, tested with Node 24), pnpm 10 (set by `packageManager`; with corepack: `corepack enable`, or `corepack enable --install-directory ~/.local/bin pnpm` if Node is installed system-wide) and Docker for PostgreSQL and the proposals CI.

```bash
pnpm install
pnpm dev                                # character in the client :5173
pnpm check                              # lint + format + typecheck + tests + build (what the CI runs)
pnpm e2e                                # interface e2e tests (Playwright; once: pnpm --filter @universe/client e2e:install)
pnpm --filter @universe/<package> test  # tests of one package
pnpm --filter @universe/<package> build
pnpm db:up                              # platform PostgreSQL
pnpm desktop                            # starts Electron
pnpm desktop:test                       # tests the character and the workshop regression
pnpm desktop:graphics                   # checks both worlds in Electron with graphics rendering
pnpm desktop:package                    # local Windows x64 distribution
pnpm server:image                       # local image of the dedicated server
pnpm server:package                     # CLI package in dist/
pnpm ci:image                           # trusted dependencies image
pnpm integration                        # temporary Git, offline Docker and Chromium
```

- Plugins and Game Modes are built with `universe-plugin build`. Turborepo builds them before the client.
- Without a GPU, the client is tested with `http://localhost:5173/?renderer=null`.
- Run pnpm commands inside the project folder: outside it, corepack would download another version.

## 9. How to work on each type of change

**In the engine:**

- A component is defined with `defineComponent("space:Name", zodSchema, { version })`. To change the shape of its data, bump `version` and add `migrations[previousVersion]`. Never change a schema without a migration: it would break saved worlds.
- Systems implement `System` (`phase` and `order`). Game logic goes in `fixed`.
- Game logic never reads keys: use `PlayerInputs`.
- Every modification made by an editing tool goes through `Editor`.
- To persist worlds use `WorldStore`; do not write files by hand.
- To test scene logic without a GPU: `createRuntime({ renderer: createHeadlessRenderer(), havok: await loadHavokForNode(), world })` and `runtime.step(n)`.

**A plugin** (full guide: [docs/PLUGINS.md](docs/PLUGINS.md); example: `plugins/jump-pads`):

- `plugins/<id>/` folder with `plugin.json`, `src/index.ts` (`export default definePlugin({...})`) and tests.
- Components with `component(z.object({...}))`. Their name is `<id>:Key` and must be listed in `plugin.json`.
- Systems with `defineSystem({ name, queries, onTick })`. They read a copy of the state and send commands (`ctx.world.set`, `ctx.physics.addVelocity`…) that the engine validates and applies on the next tick.
- Request only the capabilities you use. Without `world.read`, queries only see your own entities. With `world.write:own` you can modify the entities created by the plugin or that carry one of its components.
- `pnpm --filter @universe/plugin-<id> build` generates `dist/index.js` and the hash. The client catalog discovers the built packages when the client is built.
- Test the pure logic with unit tests and the whole with the model of `packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.

**A Game Mode** (example: `gamemodes/checkpoint-race`):

- It goes in `gamemodes/<id>/`, with `"kind": "gamemode"` and `defineGameMode({ rules, onStart, checkVictory, ... })`.
- The interface is described with `ui.*` (`ctx.ui.setHud` / `setScreen`), never with HTML.
- Separate the match logic into pure functions with tests, and test the whole with the model of `packages/plugin-runtime/src/__tests__/checkpoint-race.test.ts`.

**A seed world** is added as `worlds/<id>.world.json`. The client discovers it automatically and checks the identifier.

**In the client interface**: menu changes come with their e2e test in `apps/client/e2e/*.e2e.ts` (Playwright, with `?renderer=null`). Look elements up by role and accessible name, not by CSS classes.

## 10. Conventions

- Strict TypeScript, ESM and relative imports with the `.js` extension in Node packages.
- Validation of all external data with Zod.
- Tests next to the code (`*.test.ts`) with Vitest. Scene logic is tested with `createHeadlessRenderer()` (Babylon `NullEngine`).
- Formatting with Prettier (`pnpm format`).
- Everything in English (rule 8).
- Every relevant architecture decision has its ADR in `docs/adr/NNNN-title.md`.
- When you finish a relevant change, update [PROGRESS.md](PROGRESS.md) and the "Status by phase" section of [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 11. Contribution flow (current status)

Proposals are GitHub pull requests to `main`. The steps, the title format and the required sections are in [CONTRIBUTING.md](CONTRIBUTING.md). Before publishing run `pnpm check` and `node packages/contrib/bin/check-pr.mjs "Title" description.md`. Do not modify the `vanilla` branch.

| Step                                              | Status                                               |
| ------------------------------------------------- | ---------------------------------------------------- |
| Prompt for agents, copyable from the game         | Implemented                                          |
| Title and description check                       | Implemented (`check-pr.mjs`, also in GitHub Actions) |
| Board in the game with one vote per person and PR | Implemented                                          |
| Server that stores the votes                      | Running locally. **Pending** in the cloud            |
| Merging the most voted ones                       | Manual, by a maintainer and from GitHub              |

### Previous flow (phases 6–8, only in `workshop`)

| Step                                                         | Status                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| Create a proposal and branch, and edit allowed files via API | Implemented with Git configured                                 |
| Path validation by category                                  | **Implemented** (`checkProposalPath`)                           |
| Plugin manifest and permission validation                    | **Implemented** (`pluginManifestSchema`, `evaluatePermissions`) |
| Plugin execution sandbox                                     | **Implemented** (`PluginHost`, one worker per plugin)           |
| CI, previews and merge                                       | Implemented with Git and Docker                                 |
| REST API + MCP for agents                                    | Implemented                                                     |
| Voting (one Steam account = one vote)                        | Implemented                                                     |

Tokens are created from CONTRIBUTE. An agent can only modify its owner's proposals with the granted permissions. See [docs/AGENT_API.md](docs/AGENT_API.md) and [examples/agent-demo](examples/agent-demo/index.mjs). Do not store credentials in the repository.
