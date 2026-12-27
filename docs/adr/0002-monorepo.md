# ADR 0002 — pnpm + Turborepo monorepo, TypeScript 6

- Status: accepted
- Date: 2026-12-15

## Decision

- pnpm workspaces (`apps/*`, `packages/*`, `plugins/*`, `gamemodes/*`) and Turborepo for incremental builds and tests.
- Libraries compile to `dist/` with `tsc` and expose `exports` pointing to `dist`. Turborepo builds dependencies first (`^build`).
- TypeScript 6.0: 7.x (native compiler) is not compatible with `typescript-eslint` yet. Review when upgrading.
- ESM across the whole project, Vitest for tests, ESLint (flat config) and Prettier.

## Consequences

- Each plugin and Game Mode is a workspace package: it can be built and tested in isolation, just as the CI will do with a proposal.
