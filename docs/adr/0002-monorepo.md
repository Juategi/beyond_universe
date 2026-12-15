# ADR 0002 — Monorepo pnpm + Turborepo, TypeScript 6

- Estado: aceptada
- Fecha: 2026-12-15

## Decisión

- pnpm workspaces (`apps/*`, `packages/*`, `plugins/*`, `gamemodes/*`) y Turborepo para builds y tests incrementales.
- Las librerías compilan a `dist/` con `tsc` y exponen `exports` a `dist`. Turborepo construye dependencias antes (`^build`).
- TypeScript 6.0: la 7.x (compilador nativo) no es compatible todavía con `typescript-eslint`. Revisar al actualizar.
- ESM en todo el proyecto, Vitest para tests, ESLint (flat config) y Prettier.

## Consecuencias

- Cada plugin y Game Mode es un paquete del workspace: se puede compilar y probar aislado, igual que lo hará la CI con una propuesta.
