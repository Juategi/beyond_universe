# jump-pads

Example plugin: pads that launch characters and dynamic objects upward.

- **Component** `jump-pads:JumpPad`: `force` (m/s, 1–40) and `cooldown` (s).
- **Prefab** "Jump pad" for the editor: cylinder with static physics and `JumpPad`.
- **Capabilities**: `world.read` (to see pads, characters and bodies) and `physics.impulse` (to launch them).
- It does not touch `packages/engine`: everything goes through `@universe/plugin-sdk` and the sandbox.

```bash
pnpm --filter @universe/plugin-jump-pads build   # → dist/index.js and dist/meta.json
pnpm --filter @universe/plugin-jump-pads test
```

The end-to-end test (plugin in a worker + headless engine) is in
`packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.
