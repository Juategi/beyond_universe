# ADR 0001 — Babylon.js as the 3D engine

- Status: accepted
- Date: 2026-12-15

## Context

The initial prompt proposed PlayCanvas. The team has decided to use Babylon.js.

## Decision

Use Babylon.js with ES packages (`@babylonjs/core`, `@babylonjs/loaders`, `@babylonjs/gui`, `@babylonjs/havok`) and per-module imports.
`WebGPUEngine` with fallback to `Engine` (WebGL2) on the client; `NullEngine` in tests, CI and the dedicated server.

## Consequences

- Babylon is only imported from `packages/engine`. Plugins do not see it (ADR 0003).
- `NullEngine` makes it possible to simulate scenes without a GPU: proposal tests in CI and authoritative simulation on the server.
- Physics with Havok (physics V2), behind an interface of our own so we can switch to Rapier if determinism is needed.
- Since Babylon 9, modules have `.pure` variants (without side effects). We import the normal variants unless the bundle is being optimized.
