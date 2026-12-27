# ADR 0005 — Our own data-based ECS and fixed-step simulation

- Status: accepted
- Date: 2026-12-15

## Context

Plugins cannot touch Babylon (ADR 0003). Worlds are saved locally or on third-party servers (ADR 0004). The same code must simulate on the client and on the server.

## Decision

- Our own small ECS (`packages/engine/src/ecs`): numeric entities and JSON data components validated with Zod, versioned and named `namespace:Name`. bitECS (typed arrays) is ruled out because readability for agents and direct serialization take priority over raw performance. This can be revisited if profiling calls for it.
- Babylon is a backend: `RenderBridge` creates the nodes from `core:Renderable` and synchronizes `core:Transform`.
- The simulation runs at a fixed step (1/60 s) in the `Scheduler`. Havok physics is advanced explicitly (`scene.physicsEnabled = false` + `HavokPlugin.executeStep`), not inside `scene.render()`.
- For dynamic bodies, physics is in charge: their `Transform` is updated after each step. For everything else, the ECS is in charge.
- Characters use `PhysicsCharacterController` (kinematic capsule) and their input consists of abstract actions (`PlayerInput`), ready to be sent to the server.
- What the engine does not understand (components of missing plugins or of another version) is kept as an orphan and written back when saving.

## Consequences

- A dedicated server can run the same `Runtime` with `NullEngine` (it is already tested this way in CI).
- Validating with Zod on every `add` has a cost. Core systems modify data in place with `get`. In Phase 3, plugins will go through validated commands.
- Physics is not deterministic across platforms: the server will be the authority (ADR 0004).
