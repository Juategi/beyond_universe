# Project progress

Development status of Universe: which phase we are in, what was done in each one, how it was verified and what is still pending. Each part of the project is described in [AGENTS.md](AGENTS.md), and the full plan is in [docs/PLAN.md](docs/PLAN.md).

Last updated: December 26, 2026.

## Summary

**Phase 13 turns GitHub pull requests into the game's proposals.** The P key opens a board where each person gives one vote to the ones they like and copies a prompt so their agent can prepare their own. The `vanilla` branch preserves the original game. Votes are stored by a separate server, in the [`beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes) repository. **It works locally and still has to be deployed to the cloud.** Until then, other players can read the board but not vote.

Everything else is as it was in phase 12. You can move a human character and rotate or zoom the camera over an empty surface. The landscape is decorative. There are no interactive objects, building, menus, objectives, multiplayer, music or sounds.

- `pnpm dev` opens the web client in development. `pnpm desktop` runs the same scene in Electron.
- WASD or arrows to walk, Shift to run and Space to jump. Dragging the mouse rotates the camera and the wheel adjusts the distance.
- Saved worlds are kept intact. The features of earlier phases stay in the repository and are tested in a separate build (`workshop`).
- `main` receives the integrated proposals and `vanilla` preserves the base game, with the proposal board included and no community contributions.

| Phase | Name                                  | Status              | Commit                         |
| ----- | ------------------------------------- | ------------------- | ------------------------------ |
| 0     | Monorepo scaffolding                  | ✅ Completed        | `d3a0d7e`                      |
| 1     | Engine core                           | ✅ Completed        | `d3a0d7e`                      |
| 2     | Editable worlds and local persistence | ✅ Completed        | `5aec16e`                      |
| 3     | Plugin system                         | ✅ Completed        | `840e6b0`                      |
| 4     | Game Modes                            | ✅ Completed        | `3f20dc8`                      |
| 5     | Interface shell                       | ✅ Completed        | branch `fase-5/shell-interfaz` |
| 6     | Platform, Steam accounts and voting   | Implemented locally | —                              |
| 7     | Git flow, CI and releases             | Implemented locally | —                              |
| 8     | API for agents                        | Implemented locally | —                              |
| 9     | Self-hostable dedicated server        | Implemented locally | —                              |
| 10    | Desktop (Electron and Steam OpenID)   | Implemented locally | —                              |
| 11    | Lighting, shadows, sky and materials  | Implemented locally | —                              |
| 12    | Human character and movement          | Implemented locally | —                              |
| 13    | Proposals through pull requests       | Cloud pending       | branch `vanilla`               |

Besides the phases, commit `95dda5a` established that **accounts work only with Steam** (ADR 0009).

## Decisions made along the way

| Decision                                                                                                | Where it is documented |
| ------------------------------------------------------------------------------------------------------- | ---------------------- |
| Babylon.js as the engine (WebGPU with WebGL2 as fallback), Havok for physics                            | ADR 0001               |
| pnpm + Turborepo monorepo, strict TypeScript                                                            | ADR 0002               |
| Data-based plugins, with capabilities and a sandbox                                                     | ADR 0003               |
| Multiplayer only on servers hosted by players; no game infrastructure of our own                        | ADR 0004               |
| Our own ECS with a fixed step of 1/60 s; the scheduler advances the physics                             | ADR 0005               |
| Persistence through immutable revisions and explicit migrations                                         | ADR 0006               |
| One worker per plugin, asynchronous ticks with one tick of latency, every command validated in the host | ADR 0007               |
| Game Modes as plugins with a match lifecycle; declarative UI with no plugin HTML                        | ADR 0008               |
| Accounts only with Steam (SteamID64); agents without accounts of their own; no development login        | ADR 0009               |
| Local world library on top of `WorldStore`; deleting requires the trash and a confirmation              | ADR 0010               |
| Governance, proposals and publishing in an independent repository                                       | ADR 0011               |
| Authoritative simulation on self-hosted servers                                                         | ADR 0012               |
| Electron, files and a Node child process for private rooms                                              | ADR 0013               |
| Environment and graphics quality per client, independent of the simulation                              | ADR 0014               |
| Isolated movement scene and blending of the character's animations                                      | ADR 0015               |
| Proposals as GitHub pull requests, votes with Steam and manual integration                              | ADR 0016               |
| Votes server in its own repository, out of reach of the proposals                                       | ADR 0017               |
| English as the only language of the repository, including the interface and the proposals               | AGENTS.md, rule 8      |

## Detail by phase

### Phase 0 — Scaffolding ✅ (`d3a0d7e`)

- pnpm 10 + Turborepo monorepo with strict TypeScript 6, ESLint 10 (including the rule that stops plugins from importing Babylon or Node), Prettier and Vitest.
- Vite + React client with WebGPU and fallback to WebGL2. If the browser offers neither, the interface says so.
- Main menu with the unimplemented sections disabled and marked with their phase.
- Fastify platform with `GET /health` and OpenAPI at `/docs`.
- Dedicated server: `universe-server --config server.yaml` CLI with readable validation, `/health` and `/info`.
- Tested schemas for `server.yaml`, the plugin manifest, capabilities, permissions by plugin type and allowed paths by proposal category.
- `docker-compose` with PostgreSQL for the platform.

### Phase 1 — Engine core ✅ (`d3a0d7e`)

- ECS with validated components, queries, events, resources, transient entities and orphans.
- Fixed-step scheduler with phases and order, and a limit of ticks per frame.
- `universe.world` v1 world format (lossless load and save) and the Genesis seed world.
- Rendering from data (primitives, glTF, standard, grid and wireframe materials).
- Havok physics behind `PhysicsPort`.
- Character with `PhysicsCharacterController`: walking, running, jumping, collision and return to the spawn point.
- Third-person camera and input through abstract actions.
- PLAY enters Genesis with a controllable character.
- Headless tests with `NullEngine` + Havok: landing, box falling, movement, jump, collision, `killZ`, glTF and asset URL policy.

### Phase 2 — Editable worlds and local persistence ✅ (`5aec16e`)

- **Editor** (Tab), with the simulation paused and a free camera:
  - Palette to add objects.
  - Move, rotate and scale gizmos (keys 1/2/3) and click selection.
  - Inspector for name, transform, shape, material, physics and spawn point.
  - Undo and redo, duplicate, delete and focus.
- **`WorldStore`** with immutable revisions (20 are kept) over memory, IndexedDB and files with atomic writes.
- **World management**: save (Ctrl+S), history, reset, and export and import `.world`, with readable error messages and unknown components preserved.
- **Migrations**: step by step for components, and an upgrade chain for the document format.
- **Bugs found and fixed**:
  - `NullEngine` does not compute the time between frames, so the loop measures time with `performance.now()`.
  - Validation errors were shown as raw JSON; now they appear as readable messages.

### Phase 3 — Plugin system ✅ (`840e6b0`)

- **SDK** (`definePlugin`, `component`, `defineSystem`, prefabs, `PluginContext`, `CapabilityError`, core types).
- **Plugin host**:
  - One Web Worker per plugin, with a CommonJS bundle and a restricted `require`.
  - Network and storage removed from the global scope.
  - One snapshot per tick and a batch of commands validated against capabilities, ownership, schema and limits.
- **Watchdog**: infinite loops in `onTick` and `onLoad`, per-tick budget, continuous errors and invalid messages.
- **Code and data security**:
  - Component schemas as a safe subset of JSON Schema.
  - Plugin lockfile per world.
  - Integrity hash of the code.
- **`universe-plugin build` CLI**, which rejects imports from Node or from npm packages.
- **`jump-pads` plugin** with no code in the engine, and Genesis with a jump pad.
- **Engine**:
  - `addVelocity` and `applyImpulse`.
  - Launched characters stay airborne while they rise.
  - `Editor.placePrefab`.
- **Client**:
  - Plugin prefabs in the palette and forms generated from the schema.
  - **Plugins** dialog with status, capabilities, usage, rejections, log and enable/remove without losing data.
- **Design adjustment**: `world.write:own` also covers entities that carry a component of the plugin. Without this, a plugin could not move objects placed in the editor.

### Phase 4 — Game Modes ✅ (`3f20dc8`)

- **Game Mode contract** (`defineGameMode`):
  - Rules with a Zod schema, saved in the world's `rules` field.
  - Match lifecycle: `onStart`, players joining and leaving, `checkVictory` and `onEnd`.
  - The host only loads the world's Game Mode and only accepts a valid result from it.
- **Declarative UI**:
  - `text`, `timer`, `progress`, `button`, `list` and `stack` nodes.
  - The host validates it and the client draws it with no plugin HTML.
  - Buttons report back to the plugin.
- **`players.read`**: player list and join and leave notifications.
- **`checkpoint-race` Game Mode**:
  - Rings in order and laps, and a countdown that holds the player in place.
  - Marker above the next ring and a HUD with a stopwatch.
  - Optional time limit and victory with time and splits.
- **Circuit seed world**: the third ring can only be reached with the jump pad. The force was lowered from 10 to 8 m/s so that the player lands in the center of the high platform and not on the edge.
- **Engine**: `torus` shape and `rules` field in the world document (additive; the format is still v1).
- **Client**:
  - PLAY with FREE MODE and RACE; SERVER marked as pending.
  - Plugin HUD and final screen with "Play again", "Keep exploring" and "Menu".
  - Game mode selector and rules form in the **Plugins** dialog.

### Accounts only with Steam (`95dda5a`)

- **Documentation**: the decision is recorded in PROMPT, PLAN, ADR 0004, the new ADR 0009, ARCHITECTURE, AGENTS and README.
- **Identity**:
  - The identity is the SteamID64, with sign-in through Steam OpenID 2.0 (web) and session tickets (desktop, with an App ID).
  - Agents have no account of their own: they act with tokens created by a person and never vote.
- **Tests and local development**: there will be no development login; they will use a Steam simulator that is forbidden in production.
- **`server.yaml`**:
  - `auth` becomes `steam` or `none`.
  - `admins` and `whitelist` use SteamID64.
  - `auth: none` is not allowed on public servers or together with admins or a whitelist.

### Phase 5 — Interface shell ✅ (branch `fase-5/shell-interfaz`)

- **Main menu**:
  - PLAY and SETTINGS active.
  - COMMUNITY (Phase 6) and CONTRIBUTE (Phase 8) disabled, with their phase and construction tape.
  - Breadcrumb trail under the title; Escape goes back.
- **PLAY**: LOCAL WORLDS; CONNECT TO SERVER and BROWSE SERVERS pending (Phase 9).
- **Local worlds** (`WorldLibrary`, ADR 0010):
  - The list combines the saved worlds with the seed worlds not saved yet. The earlier `genesis` and `circuito` spaces are still there, without migration.
  - Create from a template (unique id derived from the name), rename, duplicate, export and import `.world` (always as a new world). Each change creates a new revision.
  - Trash: hides without deleting; worlds can be restored or exported. "Delete forever" only from the trash and with confirmation.
  - Leaving a world takes you back to the list.
  - "Reset" goes back to the original template; it is disabled for an imported world.
- **SETTINGS** (in `localStorage`, validated with Zod):
  - Rendering (automatic or WebGL2), resolution (100, 75 or 50%) and showing or hiding FPS.
  - Sensitivity and inversion of the camera's vertical axis.
  - List of controls.
  - Key remapping and audio: pending.
- **Engine**:
  - `@universe/engine/storage` entry point without Babylon: the menu lists worlds without downloading the engine (a test guarantees it).
  - `FollowCamera.setControls`.
- **E2e tests** with Playwright (`apps/client/e2e`) on the production build and with `?renderer=null`: they cover the whole menu, the full lifecycle of worlds, importing, playing and saving, Reset and SETTINGS.
- **Bugs found and fixed**:
  - On Windows, Git converted line endings to CRLF and `pnpm check` failed in Prettier on every file. `.gitattributes` sets LF.
  - The sensitivity control had no accessible name: the label was associated with the `<output>`. The e2e test caught it.
  - Inside a world, "Reset" did not leave the world as unsaved; now it does.

### Phase 6 — Community and voting

- PostgreSQL with Drizzle and an initial migration. The client uses same-origin HttpOnly cookies. Game credentials carry the SteamID64 and are signed with Ed25519.
- COMMUNITY lists proposals and results. The rules are read per category from `governance.yaml` when voting opens. The database checks the human identity when voting and guarantees one vote per SteamID and proposal.
- Tested with simulated Steam and controlled OpenID responses, PGlite and PostgreSQL 17. A real Steam session still has to be validated.

### Phase 7 — Technical integration

- Separate bare Git repository, proposal branches, validation of paths and manifests, tests and build in Docker without network. Publishing repeats the CI after the rebase and includes tags, changelog, archive and signature.
- The package reader checks the signature and serves the client from memory on a local port. The test uses an ephemeral repository. No external versions have been published.
- Automatic recovery of interrupted jobs and assisted conflict resolution are pending. See [ADR 0011](docs/adr/0011-governance-and-publishing.md).

### Phase 8 — Contributions through agents

- CONTRIBUTE lets you create proposals and manage revocable permissions. Agents have REST and MCP over stdio, with attribution to the owner. They cannot vote or publish.
- The example creates a plugin with a beacon for the editor and gets a preview through the CI. [Setup and example](docs/AGENT_API.md).

### Phase 9 — Self-hostable dedicated server

- Colyseus, 60 Hz simulation in NullEngine and Havok, bounded horizontal prediction and interpolation. Individual HUD in the race and room notices with `net.broadcast`. Network plugins run on the server with `isolated-vm`. See [ADR 0012](docs/adr/0012-self-hosted-server.md).
- PLAY lets you review permissions, versions and integrity hashes before reserving. The Steam identity is verified offline, with credentials specific to each origin. Guests are only admitted on private or unlisted servers.
- Server directory with revocable keys, reachability check and expiry. Administration from the console and by SteamID64. SQLite keeps revisions and bans. There are rotating backups and restoring adds a revision. [CLI and Docker guide](docs/SELF_HOSTING.md).

### Phase 10 — Desktop

- Electron with an isolated local client and a file-based library. The web client keeps IndexedDB. Worlds can be exchanged by exporting and importing them.
- HOST GAME lets you select a world, a private interface, capacity, port and optional password. You share an address or a code. The room persists in SQLite separately from the original. [ADR 0013](docs/adr/0013-desktop.md).
- `pnpm desktop:package` creates a folder for Windows x64 with Electron, Node, worlds, plugins and server. The [guide](docs/DESKTOP.md) describes the Steam OpenID setup and the pending Steamworks steps.

### Phase 11 — Visual quality

- Genesis and Circuit share a panoramic dawn sky, fog, warm and cool lighting, dynamic shadows and procedural materials. The mountains and the planet are part of the background.
- SETTINGS lets you choose high (2048 px), medium (1024 px) or disabled shadows and turn off the panoramic sky and fog. It applies when entering a local or network world. The world format is unchanged.
- The camera keeps its zoom when scrolling and the editor recognizes clicks on meshes. [ADR 0014](docs/adr/0014-visual-environment.md).

### Phase 12 — Character and movement

- The client creates a flat ground and a spawn point in memory. Only the character is visible on the ground, with the lighting and background of phase 11.
- The [Quaternius model](apps/client/src/assets/CREDITS.md) includes five animations. Idle, walk, run and two jumps are blended according to the movement. Havok controls the height and the landing.
- The Windows executable works without a server and keeps sound muted. [ADR 0015](docs/adr/0015-character.md).

### Phase 13 — Proposals through pull requests

- **Board** in the game with title, summary, CI status and votes. One vote per Steam account and proposal, which can be withdrawn. It warns you if the proposal changed after receiving votes.
- Copyable **prompt** with each person's idea. It guides the agent from the download to the pull request and insists on a clear title and summary.
- **Check** of the title and description on every pull request and locally, with a GitHub template and [CONTRIBUTING.md](CONTRIBUTING.md).
- **Votes server** in its own repository, with a Docker Compose setup, backups and restore. The game is tested with a mock one (`apps/client/e2e/votes.mjs`).
- **Without a votes server**, the game reads the proposals from GitHub and disables voting.
- **Desktop**: Steam sign-in, copy to the clipboard and links in the system browser.
- **CI**: the first push to GitHub failed because a test gave a plugin 300 ms to start. Now it gives 2 seconds.

## Tests

| Package                              | Tests   | What they cover                                                                                                                                                                 |
| ------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@universe/engine`                   | 76      | ECS, scheduler, migrations, world format, store (3 backends and the entry point without Babylon), headless runtime with physics, editor, camera, assets, lighting and shadows   |
| `@universe/plugin-runtime`           | 52      | jump-pads and checkpoint-race end to end, denied capabilities, isolation, Game Modes, UI, schemas, lockfile, SDK types                                                          |
| `@universe/plugin-sdk`               | 8       | Plugin and Game Mode API, manifest                                                                                                                                              |
| `@universe/gamemode-checkpoint-race` | 6       | Pure race logic                                                                                                                                                                 |
| `@universe/protocol`                 | 9       | Network messages, `server.yaml` (including the Steam rules) and public information                                                                                              |
| `@universe/contrib`                  | 12      | Pull request text, template and paths by category                                                                                                                               |
| `@universe/shared`                   | 9       | Versions, semver compatibility and reading pull requests                                                                                                                        |
| `@universe/plugin-tools`             | 3       | Plugin build and forbidden imports                                                                                                                                              |
| `@universe/plugin-jump-pads`         | 3       | Pad geometry                                                                                                                                                                    |
| `@universe/dedicated-server`         | 9       | Configuration, access, capacity, console, SQLite and isolation                                                                                                                  |
| `@universe/platform`                 | 18      | Directory, OpenAPI, Steam, identity, permissions, vote and close, review, paths and MCP                                                                                         |
| `@universe/client`                   | 35      | Prompt and board, movement, animations, physics, prediction, interpolation and world library (create, rename, duplicate, import, trash), settings, main menu, PLAY and SETTINGS |
| `@universe/desktop`                  | 7       | Allowed links, file-based revisions, trash, message validation, local resources and allowed origins                                                                             |
| **Total**                            | **247** |                                                                                                                                                                                 |
| `@universe/client` (e2e, Playwright) | 16      | Character, voting, copying the prompt and reading without a platform. Regression of the menus, worlds, multiplayer and platform in the separate build                           |
| Desktop (Playwright)                 | 3       | Startup without access to worlds and without audio. Board, vote and prompt. Regression of the private room in a temporary profile                                               |
| Graphics (Electron)                  | 2       | Idle, walk, run, standing and running jumps in automatic mode and WebGL2                                                                                                        |

## How it was verified

- Phase 12 on Windows x64. Vitest checks the skeleton tracks, the movement, the jumps and the landing with Havok. Playwright tests the keyboard, the absence of menus and the screenshots of the executable in automatic mode and WebGL2.

- Phase 11 on Windows x64 with Electron. The screenshots of both worlds were reviewed with WebGPU and WebGL2. The graphics test selected the box in Genesis, moved it with the gizmo, undid the edit and crossed the first ring of Circuit with the keyboard. The look with shadows and sky disabled was also checked.

- Phase 10 on Windows x64 with Node 24.13, Electron and Chromium with NullEngine. A world created from Circuit was opened, and the HUD of both players and the independent persistence of the room were checked. The packaged executable was also tested. Access to COMMUNITY was verified with the Steam simulator.

- Phase 9 on Node 24 and Docker Linux. Two Chromium clients with `?renderer=null` and simulated Steam entered Circuit through the directory and by address. The player who crossed the first ring moved on to the second while the other was still on the first. The private instance stopped being listed. The SQLite restore and the platform routes with PostgreSQL 17 were also tested.

- Phases 6–8 on Windows with Node 24.13 and Docker Linux. `pnpm check`, `pnpm e2e` and the 16 platform tests passed on both PGlite and PostgreSQL 17.
- The integration with PostgreSQL 17 and temporary Git created a proposal from the agent, ran the CI without network, cast a test vote and ran the CI again when integrating. Chromium verified that the beacon plugin could be enabled in Genesis from the signed preview and from the local test version `v0.1.1`. No tag was created in the development repository.
- The built platform redirected to Steam. The OpenID return was tested with controlled responses. Access with a real account and running the workflow on GitHub are pending.

- Every phase ended with `pnpm check` green before the commit. Since Phase 5, with `pnpm e2e` as well.
- The interface tests were done in the built-in development browser with `?renderer=null`, because that browser has no GPU:
  - Editing, saving, reloading, importing and exporting.
  - Plugins in real Web Workers: the player rises about 6 m at about 0.005 ms per tick.
  - Enabling and removing plugins without losing data.
  - The full race with victory and time limit, "Play again", and switching between free mode and race.
  - Phase 5: creating a world, playing it, saving it, moving it to the trash and restoring it, and SETTINGS, with no console errors.
- The physics (jumps, collisions, the route from the jump pad to the high platform) is tested in Node with real Havok.

## Known limitations

- **Voting**. The votes server is only deployed locally, so nobody else can vote yet. Hosting and a domain are missing, as is setting that origin in the desktop executable. Access with a real Steam account is untested. Without `STEAM_API_KEY`, or with a private profile, an account waits seven days from its first sign-in before it can vote.
- **Branches**. `main` and `vanilla` have no protection rules on GitHub.

The current character has a single stylized look. It is controlled with keyboard and mouse. The ground repeats and the scene restarts on closing.

### Limitations of phases 0–11

- **Download size**: the game chunk weighs ~2.9 MB (almost all Babylon), plus the Havok WASM (~2 MB) and the plugin worker (~400 kB, almost all Zod). They are only downloaded when entering a world. Reducing it is pending (Babylon `.pure` imports, a single render backend).
- **Worlds and saving**:
  - Worlds in the trash still take up space until they are permanently deleted.
  - Saving in play mode also saves the state of the simulation.
  - Changing a world's plugins or mode reloads it: the changes are kept, but the undo history starts from scratch.
- **Plugin security**:
  - A dynamic `import()` from a plugin can only be blocked with CSP on the worker. In single player, plugins from the local catalog run. On the network, the browser does not run third-party code.
  - In the browser, the CPU budget is measured by the sandbox itself. On the server, the host measures it through V8. The hang watchdog is measured by the host.
  - Browsers do not allow limiting the memory of a Web Worker.
- **Simulation and Game Modes**:
  - There is one tick of latency (16 ms) between what a plugin sees and the effect of its commands.
  - Entities created by plugins are not saved with the world (`storage.world` will come).
  - Migrations of plugin components do not exist yet.
  - The `physics.query` and `storage.world` capabilities can be declared, but they have no API yet.
- **Multiplayer**. Remote glTF models, automatic reconnection, shared editing and verification over the Internet with real Steam and TLS are pending. The badge compares the declared metadata with the local distribution. It does not prove which binary a third party runs.
- **Interface**:
  - Settings apply when entering a world, not while playing.
  - The e2e tests are not part of `pnpm check`, because they need Chromium (`pnpm --filter @universe/client e2e:install`). The CI workflow runs them separately.
- **Minor details**:
  - After a jump, the character can end up to 7 cm lower than at rest (Havok contact margin; invisible to the naked eye).
  - Shadows are limited to a 48 m area around the camera target. There is no post-processing.

- **Desktop**. The tests used two clients on the same computer. Tests with two computers on a local network, other GPUs, distribution signing and real Steam are pending.

## Work after the 0–10 plan

- Phase 11 improved the graphics and phase 12 narrowed the game down to the character's movement. The rest of the systems are left out of this version.

- Settle the App ID decision before integrating session tickets, the Steam server browser and Steam Datagram Relay. The [desktop guide](docs/DESKTOP.md) lists the steps.

## Pending decisions

Decisions for the project owner that are not confirmed yet. The implemented options are defaults that can be changed.

| Decision                              | Phase | Status                        | Detail                                                                                                                                                                                                                                                                         |
| ------------------------------------- | ----- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What SETTINGS includes                | 5     | Proposal applied, unconfirmed | Today: rendering (automatic or WebGL2), resolution, shadows, sky and fog, FPS, camera sensitivity and inversion, and list of controls. Key remapping and audio, pending. Still to confirm whether anything is superfluous or missing (for example, language or accessibility). |
| How local worlds are deleted          | 5     | Proposal applied, unconfirmed | Trash that hides without deleting, and "Delete forever" only from there and with confirmation (ADR 0010). Alternative: delete directly with confirmation and a prior export.                                                                                                   |
| GitHub or our own Git                 | 7     | Settled, GitHub (ADR 0016)    | Independent Git with simple-git and Docker without network, as planned. The GitHub workflow verifies the development repository. The GitHub App alternative remains open.                                                                                                      |
| Steam Web API key                     | 6     | Proposal applied, unconfirmed | Optional. If the date is not available, it counts from the first verified Steam session. The default wait is seven days.                                                                                                                                                       |
| Pay for a Steam App ID (Steam Direct) | 10    | Open                          | Without an App ID, only sign-in with Steam OpenID works. With it come session tickets on desktop, the Steam server browser and Steam Datagram Relay.                                                                                                                           |

## Commit history

| Commit    | Date             | Description                                                      |
| --------- | ---------------- | ---------------------------------------------------------------- |
| `c537e78` | 2026-12-26       | Phases 6 to 12                                                   |
| `a54f247` | 2026-12-20       | Phase 5, menu, local worlds and SETTINGS                         |
| `95dda5a` | 2026-12-15 16:52 | Accounts only with Steam                                         |
| `3f20dc8` | 2026-12-15 16:44 | Phase 4: Game Modes, declarative UI and the checkpoint-race race |
| `840e6b0` | 2026-12-15 16:23 | Phase 3: plugin system with sandbox and jump-pads plugin         |
| `5aec16e` | 2026-12-15 15:56 | Phase 2: editable worlds and local persistence                   |
| `d3a0d7e` | 2026-12-15 13:03 | Phases 0 and 1: monorepo and engine core (Babylon.js + Havok)    |
