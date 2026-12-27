# ADR 0003 — Data-based plugins, with capabilities and a sandbox

- Status: accepted; implemented in Phase 3 (details in [ADR 0007](0007-plugin-sandbox.md))
- Date: 2026-12-15

## Decision

- Plugins interact with the world through serializable entities and components, never with Babylon objects.
- Each plugin declares the capabilities it needs in `plugin.json`. There are no capabilities for external network, files, DOM or `eval`.
- `world.write:any` is only available to Game Modes.
- Isolated execution: one Web Worker per plugin on the client; `isolated-vm` on the dedicated server; containers without network in CI.
- Time budget per tick, and entity and memory limits per plugin.

## Consequences

- A third-party server can send plugins to the client without compromising it.
- Worker↔engine communication adds latency; it is mitigated with command batches per tick (to be measured in Phase 3).
