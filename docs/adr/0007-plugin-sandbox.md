# ADR 0007 — Plugin sandbox: one worker per plugin, asynchronous ticks and validation in the host

- Status: accepted
- Date: 2026-12-15
- Builds on: [ADR 0003](0003-plugins-data-and-sandbox.md)

## Context

A third-party server can send plugins to the client (ADR 0004), so a plugin's code is not trusted. In addition, a plugin with a bug must not be able to freeze the game or corrupt the world.

## Decision

- **One sandbox per plugin**: a Web Worker on the client, `worker_threads` in Node (tests and tools) and, on the dedicated server, `isolated-vm` (Phase 9). The host talks to all of them through the same interface (`SandboxEndpoint`) and the same message protocol (`protocol.ts`).
- **Asynchronous ticks with one tick of latency.** At the end of each fixed tick, the host sends each plugin a snapshot with only the queries it declared. The plugin replies with a batch of commands, which is applied at the start of the next tick, before the core systems. If a plugin has not replied yet, it is not sent another tick: the time accumulates and is passed to it in the next one. The world never waits for a plugin.
- **The host does not trust the sandbox.** Every message is validated with Zod. Every command is checked against the granted capabilities, the ownership of the entity (`world.write:own` allows modifying the entities created by the plugin and those that carry one of its components, because whoever put it there authorized the plugin to control them; destroying, only the created ones), the component schema, the entity limit and the range of the vectors. Whatever is rejected is logged and returned to the plugin. The SDK also checks capabilities (`CapabilityError`), but only to give better errors: the barrier is the host.
- **Watchdog**: a tick with no reply within `hangTimeoutMs` (1 s) terminates the sandbox (infinite loop), and the same happens with `onLoad` (3 s). A plugin that continuously exceeds its `tickBudgetMs` gets a warning and is then disabled; it is also disabled after 30 consecutive ticks with exceptions. A malformed message disables it immediately.
- **CommonJS code with a restricted `require`.** `universe-plugin build` bundles the plugin with esbuild (`platform: neutral`), leaving out only `@universe/plugin-sdk` and `zod`. The sandbox evaluates the bundle with a `require` that only resolves those two modules. This way bundles take up just a few kB and a Node import fails at build time.
- **Integrity**: the build writes `dist/meta.json` with the `sha256-…` hash of the bundle. The host refuses to run code that does not match.
- **Component schemas**: the plugin declares them with Zod and the sandbox exports them to JSON Schema. The host accepts only a subset (objects, numbers, integers, strings with a maximum length, enums, booleans, lists and tuples; no `$ref`, `pattern` or unions, with nesting and size limits) and converts it to Zod. The editor generates the forms from that same description. A plugin can only define components in its own namespace (`<id>:Name`) and they must match those in `plugin.json`.
- **Lockfile**: the world's `plugins` field pins exact versions. On load, `resolvePlugins` upgrades to a newer compatible version (and says so), and does not load versions that are incompatible, older or for another engine. Whatever is not loaded leaves its components as orphans, with no data loss.
- Entities created by plugins are **transient**: they are not saved with the world. Persistence of their own will come with `storage.world`.

## Consequences

- A hung or slow plugin does not affect the game loop or the other plugins (there are tests for this). The cost is one tick of latency (16 ms) between what a plugin sees and the effect of its commands, which is acceptable for game mechanics.
- The snapshot is copied on every tick (structured clone). With few entities it is negligible (jump-pads: ~0.005 ms per tick in the browser). If needed, only the changes can be sent.
- Known, honest limitations:
  - In the browser, the sandbox removes `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB` and other APIs from the global scope. A dynamic `import()` to another domain can only be blocked with a CSP header for the worker. This is left for Phase 9, which is when plugins from third-party servers arrive; until then only the official plugins included in the client run, with a verified hash.
  - The CPU budget is measured by the sandbox itself, so a hostile plugin could falsify it. The hang watchdog is measured by the host, and a busy worker does not slow down the main thread.
  - Browsers do not allow limiting the memory of a Web Worker. In Node, `resourceLimits` is used, and on the dedicated server `isolated-vm` will limit it.
  - `worker_threads` isolates hangs but **is not a security barrier** in Node: it is only used for tests and tools with trusted plugins.
  - Pending: migrations of plugin components (the migration functions would have to run in the sandbox), and the `storage.world` and `net.broadcast` capabilities (Phase 9). They can be declared, but they have no API yet. `ui.hud`, `ui.panel` and `players.read` arrived in Phase 4 ([ADR 0008](0008-game-modes-and-declarative-ui.md)).
