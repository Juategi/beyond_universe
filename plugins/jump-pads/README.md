# jump-pads

Plugin de ejemplo: plataformas que lanzan hacia arriba a personajes y objetos dinámicos.

- **Componente** `jump-pads:JumpPad`: `force` (m/s, 1–40) y `cooldown` (s).
- **Prefab** «Plataforma de salto» para el editor: cilindro con física estática y `JumpPad`.
- **Capacidades**: `world.read` (ver plataformas, personajes y cuerpos) y `physics.impulse` (lanzarlos).
- No toca `packages/engine`: todo pasa por `@universe/plugin-sdk` y el sandbox.

```bash
pnpm --filter @universe/plugin-jump-pads build   # → dist/index.js y dist/meta.json
pnpm --filter @universe/plugin-jump-pads test
```

La prueba de extremo a extremo (plugin en un worker + motor headless) está en
`packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.
