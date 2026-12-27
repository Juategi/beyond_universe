# ADR 0006 — Local persistence through immutable revisions and explicit migrations

- Status: accepted
- Date: 2026-12-15

## Context

Worlds live on the player's computer or on the server of whoever hosts them (ADR 0004). An update to the engine or to a plugin must never destroy anyone's work.

## Decision

- `WorldStore` saves each version of a world as an **immutable revision** (`worlds/<id>/rev/<n>`) plus an index. The document is written first and the index afterwards, so a failure halfway through does not leave the index pointing to nothing. The last 20 are kept.
- The store relies on a minimal key-value backend with three implementations: memory, IndexedDB (browser) and files with atomic writes (Node/Electron). The dedicated server will add SQLite.
- Components declare a `version` and step-by-step migrations (`n → n+1`). Loading migrates in memory and the original document is not modified. The next save creates a new revision with the migrated data, and the previous one is still available to go back to.
- What cannot be migrated (a missing step, a newer version or a missing plugin) is kept as an orphan and written back intact.
- The document has its own format version with a chain of conversions. A document in a newer format is rejected with a clear message and is not half-interpreted.
- The editor only modifies the ECS through operations with per-entity snapshots, which provides undo/redo and detection of unsaved changes.

## Consequences

- Local rollback: the history lets you load any revision that has been kept.
- Storage cost: up to 20 full copies per world. This is acceptable for small worlds; if they grow a lot, differences between revisions can be stored instead.
- Plugin authors must write migrations when changing schemas. `AGENTS.md` requires it.
