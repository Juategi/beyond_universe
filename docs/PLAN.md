# MVP development plan

A game platform built by the community and its AI agents. Engine: **Babylon.js**. Multiplayer: **private servers hosted by the players themselves**. Accounts: **Steam only**.

Starting point: there is no previous repository, so the project is created from scratch. This plan replaces steps 1–6 of section 12 of the prompt ("before programming"): the agent can go straight to Phase 0.

---

## 0. Which infrastructure we operate and which we don't

| Piece | Who operates it | Notes |
|---|---|---|
| **Governance platform** (Steam accounts, proposals, votes, agent API) | Us | Small service with no game state: PostgreSQL + API. It stores no credentials: Steam provides the identity. |
| **Universe repository + CI + version publishing** | Us | Produces the official builds (client, dedicated server and signed plugins). |
| **Public server directory** | Us (optional and lightweight) | Just a listing: name, address, capacity, version, plugins and heartbeat. It carries no game traffic. Steam offers its own server browser once there is an App ID. |
| **Game servers** | **The players** | Dedicated server binary/Docker or "host from the client". Each operator decides whether it is private or public, how many players it admits, which world it loads and which plugins it uses. |
| **Multiplayer worlds** | **The server operator** | They are saved on their machine (SQLite). We do not store third-party worlds. |
| **Single-player worlds** | **The player** | Saved locally (file system on desktop, IndexedDB on the web). |

Consequence: our infrastructure cost does not grow with the number of connected players, only with community activity (proposals, CI and previews).

---

## 1. Technical decisions

| Area | Decision | Why |
|---|---|---|
| 3D engine | Babylon.js (`@babylonjs/*` ES packages) | Decision made. It also brings WebGPU + WebGL2, `NullEngine` for tests and servers without a GPU, glTF loaders, GUI, editing gizmos and an inspector. |
| Render backend | `WebGPUEngine` with fallback to `Engine` (WebGL2) | Performance without losing compatibility. |
| Physics | Havok (Babylon physics V2) behind a `PhysicsPort` interface | Native integration (bodies, aggregates, `PhysicsCharacterController`). The interface allows switching to deterministic Rapier if needed. |
| ECS | Our own lightweight ECS, with **serializable JSON** components validated with Zod | Components have to be serialized for saving, networking and the sandbox. Babylon is only used as the render and physics backend. |
| UI | React (menus and panels) in an HTML layer over the canvas; `@babylonjs/gui` only for in-world UI | Keeps the UI out of the render loop and is simpler to extend. |
| Monorepo | pnpm workspaces + Turborepo | Incremental builds and tests per package. |
| Platform (central backend) | Fastify + `@fastify/swagger` + PostgreSQL (Drizzle) | Schema validation and generated OpenAPI: the agent API documents itself. |
| Dedicated server | Node process with Colyseus, Babylon `NullEngine` + Havok and SQLite (`better-sqlite3`) | A single self-contained process, easy to distribute and to run on any machine. No Redis or Postgres for the operator. |
| Server distribution | Docker image + npm package with a CLI (`universe-server`) + server embedded in the Electron app | Covers everything from a VPS to "I'm opening a game for my friends". |
| Accounts | **Steam only.** The identity is the SteamID64. Sign-in with Steam OpenID 2.0 (web; no need to be a Steam partner) and with Steam session tickets in the desktop app (once there is an App ID). No registration of our own, user passwords, email or other providers | One identity per person, no credentials to safeguard, and consistent with "one Steam account = one vote". |
| Identity on third-party servers | Signed tokens (Ed25519) that the platform issues after signing in with Steam, with the SteamID as subject, verifiable offline; Steam session tickets once there is an App ID | The player's server does not need to call our API or Steam's to validate each player, or see any credentials. The identity is still the Steam account. |
| Persistence | `WorldStore` with IndexedDB (web), file (desktop) and SQLite (dedicated server) implementations | A single world format, three storage media. |
| Plugin sandbox (client) | One Web Worker per plugin, with the API exposed through messages | No access to the DOM, Babylon or the network. It can be terminated if it exceeds its limits. Critical because a third-party server can send plugins to the client. |
| Plugin sandbox (dedicated server and CI) | `isolated-vm` on the dedicated server; CI in Docker containers without network | Protects the operator's machine and our CI. |
| Git | System `git` through `simple-git`, in a universe repository managed by the platform | Real Git: real branches, diffs, merges and tags. It can be mirrored to GitHub later. |
| Agent API | REST/OpenAPI **+ MCP server** with the same operations | MCP is the native tool format for agents. The REST API remains available for any other client. |
| Tests | Vitest, Babylon `NullEngine` (headless simulation), Playwright (UI e2e) | Every proposal can be validated in CI without a GPU. |
| Desktop | Electron + `steamworks.js` | Allows embedding the dedicated server and has the most mature Steam integration. |

Each decision is documented as an ADR in `docs/adr/NNNN-title.md`.

---

## 2. Architecture

```
┌───────────────────────── CLIENT (web / Electron) ────────────────────────┐
│  React UI shell: PLAY · COMMUNITY · CONTRIBUTE · SETTINGS · mode HUD     │
│  ┌──────────────────────────── @universe/engine ───────────────────────┐ │
│  │  World (ECS) ── Systems ── Scheduler (fixed tick)                   │ │
│  │   RenderSystem → Babylon   PhysicsSystem → Havok   AssetSystem      │ │
│  │   PluginHost ──postMessage──► [Worker plugin A] [Worker mode X]     │ │
│  │   WorldStore (IndexedDB / files)       NetClient (Colyseus)         │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│  [Electron] embedded dedicated server for "host game"                    │
└───────┬───────────────────────────────────────┬──────────────────────────┘
        │ REST (governance, login, directory)   │ WebSocket (game)
        ▼                                       ▼
┌──────── PLATFORM (us) ─────────┐    ┌───── DEDICATED SERVER (players) ──────┐
│ Fastify: auth · proposals ·    │    │ Colyseus: one room per world          │
│ votes · agents (REST + MCP) ·  │◄───│ NullEngine + Havok (authoritative)    │
│ server directory               │ heartbeat (only if public)                 │
│ Contrib: git repo · Docker CI  │    │ PluginHost (isolated-vm)              │
│ Signed releases                │    │ SQLite: worlds, backups, bans         │
│ PostgreSQL                     │    │ server.yaml: capacity, visibility     │
└────────────────────────────────┘    └───────────────────────────────────────┘
```

### Non-negotiable principles

1. **Plugins never touch Babylon.** They create entities and components (`Transform`, `Renderable`, `Collider`, `RigidBody`…). The core systems translate that state to Babylon. This enables the sandbox, serialization and networking, and lets the render evolve without breaking plugins.
2. **All world state is data.** If it can't be serialized, it isn't part of the world.
3. **Code and data are separate.** Code lives in Git and is distributed in releases. Worlds live with whoever hosts them.
4. **The core is neutral.** The core contains no health, inventory, damage or score. All of that is plugins or Game Modes.
5. **Votes don't bypass validations.** Integrating something into `main` requires green checks *and* an approved vote.
6. **The same code runs solo and on a server.** A single-player world is a "local server" without a network: the game and plugin logic is identical in both cases.

---

## 3. Self-hosted multiplayer

### Ways to host

| Mode | Who it's for | How |
|---|---|---|
| **Host from the client** | Games among friends | Electron starts the embedded dedicated server. Players are invited with an address or code. |
| **Dedicated server (CLI)** | Communities with a PC or VPS | `npx universe-server --config server.yaml`. |
| **Docker** | Operators with infrastructure | `docker run -v ./data:/data -p 7777:7777 universe/server`. |

### `server.yaml`

```yaml
name: "Ana's world"
port: 7777
visibility: private        # private | unlisted | public
password: null             # optional: server access password (not an account)
maxPlayers: 16             # capacity decided by the operator
tickRate: 30
world: genesis
gameMode: free             # or an installed Game Mode
universeVersion: "0.1.0"   # official version of main that it serves
plugins:                   # server lockfile
  jump-pads: "1.0.0"
allowUnofficialPlugins: false
auth: steam                # steam | none (private or LAN servers only, no identity)
admins: ["76561198000000000"]  # SteamID64
whitelist: []
backups: { everyMinutes: 30, keep: 20 }
```

- **private**: players can only join with the address and password or an invitation.
- **unlisted**: players can join with a connection code, but it does not appear in the directory.
- **public**: sends a heartbeat to the directory with name, capacity, occupancy, version, Game Mode and plugins. The directory removes servers that stop sending it.

### Trust and security

- The client compares the server version with the official releases. Servers show the **Official** badge (`main` only) or the **Modified** badge (plugins that have not been integrated).
- Before joining a server with plugins the player doesn't have, the client shows the list of plugins and the permissions they request. Official plugins are signed and their hash is verified.
- Server plugins always run in the client's sandbox, even if the server belongs to a stranger.
- The identity is always a Steam account: it is validated with the token signed by the platform (subject = SteamID) or with a Steam ticket. The server never receives passwords. Admins, whitelist and bans are configured by SteamID64.
- `auth: none` is only allowed on private or unlisted servers: players join without an identity (useful on a LAN or among friends) and there are no accounts of any kind.
- Moderation tools are local to the server: bans, whitelist, admins and console commands.

### Connectivity

- MVP: direct connection (IP or domain + port) and documented port forwarding.
- Later: Steam Datagram Relay once there is an App ID. Offering a relay of our own would go against the philosophy of not operating game infrastructure, so it is ruled out unless decided otherwise.

---

## 4. Monorepo structure

```
/
├─ AGENTS.md
├─ apps/
│  ├─ client/                 # Vite + React + Babylon
│  ├─ platform/               # Fastify: governance, agent API, MCP, directory
│  ├─ dedicated-server/       # Colyseus + NullEngine + SQLite + CLI (self-hostable)
│  └─ desktop/                # Electron, embeds dedicated-server (Phase 9)
├─ packages/
│  ├─ engine/                 # ECS, scheduler, core systems, Babylon adapter
│  ├─ plugin-sdk/             # types and helpers for plugin authors
│  ├─ plugin-runtime/         # sandbox host, capabilities, limits
│  ├─ protocol/               # client↔server network messages, server.yaml schema
│  ├─ shared/                 # common Zod schemas, platform API types
│  └─ contrib/                # git service, CI pipeline, previews
├─ plugins/jump-pads/
├─ gamemodes/checkpoint-race/
├─ worlds/genesis.world.json
├─ docs/  (ARCHITECTURE, PLUGINS, AGENT_API, CONTRIBUTING_FLOW, SELF_HOSTING, adr/)
└─ infra/ (platform docker-compose, dedicated server Dockerfile, CI runner)
```

---

## 5. Plugins and Game Modes

### Manifest (`plugin.json`)

```json
{
  "id": "jump-pads",
  "version": "1.0.0",
  "kind": "system",
  "engine": "^0.1.0",
  "entry": "dist/index.js",
  "runsOn": ["client", "server"],
  "permissions": ["world.read", "world.write:own", "physics.impulse", "input.read", "ui.panel"],
  "limits": { "tickBudgetMs": 2, "maxEntities": 500, "memoryMb": 32 },
  "components": ["schemas/JumpPad.json"],
  "dependencies": {}
}
```

`kind` can be `content`, `system` or `gamemode`. `runsOn` indicates where the logic runs: in multiplayer, the authoritative logic runs on the server, and only prediction and UI run on the client.

### MVP capabilities

| Capability | Allows |
|---|---|
| `world.read` | Querying entities and components. |
| `world.write:own` | Creating, modifying and deleting only the entities the plugin itself creates. |
| `world.write:any` | Modifying any entity (Game Modes only and with stricter review). |
| `physics.impulse` / `physics.query` | Applying impulses and casting rays. |
| `input.read` | Reading abstract input actions (not raw keys). |
| `ui.panel` / `ui.hud` | Declaring panels and HUD with a declarative schema. |
| `storage.world` | Persisting its own data in the world. |
| `net.broadcast` | Sending events to the players in the room. |
| `players.read` | Reading the list of connected players (no personal data). |

There is no capability for external network access, the file system, the DOM or `eval`.

### Life cycle and API (SDK)

```ts
export default definePlugin({
  components: { JumpPad: z.object({ force: z.number().min(0).max(50) }) },
  onLoad(ctx) { /* registers systems and panels */ },
  systems: [{
    name: "jumpPadTrigger",
    query: ["JumpPad", "Transform"],
    onTick(ctx, entities, dt) { /* ctx.physics.impulse(...) */ },
  }],
  onUnload(ctx) {},
});
```

A **Game Mode** is a `kind: "gamemode"` plugin that adds:

- `rules`: its own configuration validated with Zod.
- `onStart / onPlayerJoin / onPlayerLeave / onEnd`.
- `checkVictory(ctx) → { winner?, reason } | null`.
- `ui`: its own HUD and screens (with a declarative schema).
- Its own systems and components. It is not limited to adjusting parameters.

Each world and each server declare a `gameMode` and plugins with pinned versions (lockfile).

### Limits and isolation

- The host measures the time of each `onTick`. If a plugin consistently exceeds its budget, it gets a warning and is then disabled.
- If there is an infinite loop, the Worker (or the `isolated-vm` isolate) is terminated and the world keeps running.
- The changes a plugin makes are applied as a batch of commands validated against its capabilities and schemas.

### MVP examples

- **`jump-pads` plugin**: placeable pads that launch the player.
- **`checkpoint-race` Game Mode**: checkpoint rings, stopwatch, HUD and victory condition. It works solo and on a server with several players.

---

## 6. Contribution flow

```
draft → in_development → checks_running → ┬─ checks_failed ─(new commit)───┐
                                          └─ preview_ready → voting ──┬─ approved → merging → merged
                                                                      ├─ rejected
                                                                      └─ expired (no quorum)
```

1. A player or an agent creates a proposal. The platform creates the `proposal/<id>-<slug>` branch from `main`.
2. The agent modifies files **only within the paths allowed for the category**:
   - content → `plugins/<new>/assets/**`, `worlds/**`;
   - system or mechanic → `plugins/<new>/**`;
   - Game Mode → `gamemodes/<new>/**`;
   - architecture → `packages/**`, `apps/**`, which also requires maintainer review.
3. Each push starts the pipeline in a container without network: lint → typecheck → manifest validation → permissions diff → tests → headless simulation with `NullEngine` → build.
4. If everything is green, a **preview** is generated: a bundle of the branch's plugins that the client loads **locally** (solo or on the player's own server). There is no need for a server of ours for each preview.
5. Voting opens.
6. If the proposal is approved: rebase onto `main`, the pipeline runs again, merge, `vX.Y.Z` tag, `CHANGELOG`, and the signed release is published (client, dedicated server and plugins).
7. Server operators update whenever they want. The client knows which versions it is compatible with.
8. **Community worlds** are servers or local worlds with their own lockfile. They can use plugins that have not been integrated (**Modified** badge).

---

## 7. Voting

Configuration in `apps/platform/config/governance.yaml`, reloaded without a restart:

```yaml
voting:
  durationHours: 72
  allowVoteChange: true
  minAccountAgeDays: 7
  categories:
    content:      { quorum: 10,  approval: 0.60 }
    mechanic:     { quorum: 20,  approval: 0.60 }
    system:       { quorum: 30,  approval: 0.65 }
    gamemode:     { quorum: 30,  approval: 0.65 }
    architecture: { quorum: 100, approval: 0.80, requiresMaintainerReview: true }
```

- `accounts(id, steam_id UNIQUE, ...)`: **one account per SteamID and no account without Steam**. No passwords or emails are stored.
- `votes(proposal_id, account_id)` with `UNIQUE` and `UPSERT` while voting is still open.
- Agents have no account of their own: they use tokens with scopes that a person creates from their account (`agent_tokens`). Their actions are recorded as done by an agent on behalf of that account. A trigger prevents voting with an agent session: only the person votes, with their Steam session.
- Sign-in: Steam OpenID 2.0 on the web (works without being a Steam partner) and Steam session tickets on desktop. `minAccountAgeDays` uses the age of the Steam account when the profile shows it.
- **There is no development login.** Tests and local development use a *Steam simulator* that implements the same verification interface with test SteamIDs. It is not another account system: the platform refuses to start with it if `NODE_ENV=production`.

---

## 8. Persistence, versioning and rollback

- **A single world format**: ECS JSON with a `schemaVersion` per component, plus the plugin lockfile.
- **Storage media**: IndexedDB (web client), files (Electron) and SQLite (dedicated server). All behind `WorldStore`.
- Each component declares `version` and `migrations`. When a world is loaded, it is migrated and a new copy is saved. **The original is never overwritten.**
- The dedicated server makes periodic backups and **a mandatory backup before updating** to a new version of the universe.
- Rollback for the operator: go back to the previous server version (`universe-server@0.1.x` or the previous Docker image) and restore the backup with `universe-server restore <id>`.
- Rollback of the official universe: revert the merge in `main` and publish a corrective release.
- If a plugin is missing, its components are kept as orphan data without running.
- Exporting and importing worlds (`.world` file) to move a world from solo to a server or between servers.

---

## 9. Phases

Each phase ends with `pnpm build && pnpm test` green, the documentation updated and a summary of what works and what is still pending.

### Phase 0 — Scaffolding and decisions
- pnpm + Turborepo monorepo, strict TS, ESLint, Prettier, Vitest.
- Skeletons of `apps/client` (empty Babylon scene), `apps/platform` (`/health` endpoint), `apps/dedicated-server` (CLI that validates `server.yaml` and answers `/health`) and base packages.
- `docker-compose` with Postgres for the platform.
- `docs/ARCHITECTURE.md`, initial ADRs and first draft of `AGENTS.md`.
- **Done when**: everything compiles and each package has a green test.

### Phase 1 — Engine core
- ECS, fixed-tick scheduler, Babylon adapter (WebGPU with fallback), rendering, glTF assets.
- Havok behind `PhysicsPort`, character with `PhysicsCharacterController`, third-person camera and action-based input.
- Empty `genesis` world.
- **Done when**: the character moves in the browser and passes a 600-tick simulation with `NullEngine`.

### Phase 2 — Editable worlds and local persistence
- Edit mode with `GizmoManager`, `WorldStore` (IndexedDB and files), migrations, exporting and importing `.world`.
- **Done when**: after editing, saving, reloading and loading, the world is identical. There are migration tests.

### Phase 3 — Plugin system
- `plugin-sdk`, `plugin-runtime` (Workers, capabilities, budgets), lockfile and `jump-pads` plugin.
- **Done when**: `jump-pads` works without touching `packages/engine` and there are tests for denied capabilities and for infinite loop isolation.

### Phase 4 — Game Modes
- Game Mode contract, declarative UI and `checkpoint-race` Game Mode in solo.
- **Done when**: from PLAY, players enter free mode or a race that ends with a victory and a time.

### Phase 5 — Interface shell
- PLAY / COMMUNITY / CONTRIBUTE / SETTINGS menu with a "universe under construction" look.
- PLAY with three options: local worlds, connect to a server (address) and browse public servers (the last one connected in Phase 9).
- Everything that doesn't work yet is explicitly marked as "pending".
- **Done when**: the e2e tests navigate the whole menu.

### Phase 6 — Platform: accounts, proposals and voting
- Fastify, Drizzle, Steam-only sign-in (OpenID 2.0; Steam simulator for tests and local development), issuing signed identity tokens with the SteamID as subject, proposals, configurable voting and OpenAPI.
- COMMUNITY connected.
- **Done when**: there are integration tests for all the voting rules.

### Phase 7 — Git flow, CI and releases
- Universe repository, branches per proposal, path allowlist, pipeline in Docker, preview bundles that the client loads locally, merge, tags, changelog and signed releases.
- **Done when**: a test proposal goes through the whole flow and the resulting release loads in the client.

### Phase 8 — API for agents
- Agent tokens with scopes, created by a person from their Steam account; REST + MCP and CONTRIBUTE connected.
- `AGENTS.md`, `docs/AGENT_API.md` and `examples/agent-demo`.
- **Done when**: the example script gets a green preview without human intervention.

### Phase 9 — Self-hostable dedicated server
- One Colyseus room per world, authoritative simulation (`NullEngine` + Havok), interpolation and prediction on the client.
- Plugins on the server with `isolated-vm`, lockfile synchronization with the client and a permissions screen before joining.
- Complete `server.yaml` (capacity, visibility, access password, whitelist and admins by SteamID64), SQLite, backups, `restore` and admin console.
- Offline validation of identity tokens.
- Public server directory on the platform (heartbeat, listing with capacity and occupancy) and browser in PLAY.
- Docker image, CLI package and `docs/SELF_HOSTING.md`.
- **Done when**: two clients play `checkpoint-race` on a server started with Docker, and the server appears in the browser when public and disappears when private.

### Phase 10 — Desktop
- Electron with an embedded server ("Host game"), saving to files and documented steps for Steam (App ID, session tickets, Steam server browser, Steam Datagram Relay).
- **Done when**: a game is hosted from the desktop app and another client joins.

### Phase 11 — Visual quality (extension of the original plan)
- Lighting, dynamic shadows, sky, fog and materials in the local and network client. Keep compatibility with saved worlds and with the server without a GPU.
- Verified in Genesis and Circuit with WebGPU and WebGL2, including editor selection and keyboard movement.

### Phase 12 — Human character and movement

- Open an empty single-player scene with a third-person camera. The only game control is moving the character. Leave out building, interactive objects, menus, objectives and audio.
- Blend the idle, walk, run and jump animations with the physics simulation and test the character both on the web and on Windows. Keep the data and tests from earlier phases separate.

### Phase 13 — Proposals through pull requests

- Use the public GitHub repository for proposals. Keep the original game in the `vanilla` branch and integrate the most voted changes into `main`.
- Offer, inside the game, the board of open pull requests, with one vote per person and proposal, and a prompt for an agent to download the game, make the change and publish a proposal that can be understood at a glance.
- **Done when**: a real pull request appears in the game, two Steam accounts vote on it and a maintainer integrates it. Deploying the votes server to the cloud is still needed to complete it.

> Phases 1–4 (engine) and 6 (platform) can progress in parallel. Phase 9 depends on 1–4 and on the token issuing from phase 6.

---

## 10. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A malicious server sends harmful plugins to the client | Mandatory sandbox on the client, permissions screen before joining, Official or Modified badge, and signature and hash of the official plugins. |
| A plugin damages the operator's machine | `isolated-vm` with memory and CPU limits. No network or file capabilities. |
| Identity spoofing on third-party servers | Steam identities only: tokens signed by the platform (subject = SteamID) and verified offline, or Steam tickets. Servers never see credentials. |
| Spam or false data in the public directory | Heartbeat signed with a token from the operator's Steam account, reachability check from the directory and per-account limits. |
| NAT and closed ports for home players | Document port forwarding and use Steam Datagram Relay once there is an App ID. |
| Version fragmentation across servers | Semantic versioning of the protocol, the client supports the N-1 range, and incompatibility is shown in the browser before joining. |
| Migrations that break operators' worlds | Mandatory backup before updating, migrations tested in CI and documented `restore`. |
| Sandbox escape in CI | Containers without network and with limited CPU and memory. |
| Worker↔engine message latency | Batches of commands per tick, compact snapshots and `ArrayBuffer` transfer. |
| Non-deterministic Havok | The server is the source of truth. If needed, deterministic Rapier behind `PhysicsPort`. |
| Vote manipulation | One Steam account per vote, minimum account age and a ban on agent votes in the database. |
| Babylon bundle size | ES imports per module and lazy loading of the inspector and the loaders. |

---

## 11. Outside the MVP or simulated

- **Preview video**: local playable preview only.
- **Steam features with an App ID**: ownership verification, session tickets, Steam server browser and Steam Datagram Relay. Without an App ID, sign-in still works with Steam OpenID.
- **Traffic relay of our own**: ruled out by design.
- **Managed server hosting**: we don't offer it. Players host their own.
- **Plugin UI with their own React in a sandboxed iframe**.
- **Marketplace, author reputation and central content moderation**.
