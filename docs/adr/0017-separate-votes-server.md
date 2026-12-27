# ADR 0017 — The votes server lives in its own repository

Accepted in phase 13. It completes [ADR 0016](0016-proposals-by-pull-request.md), which placed the votes in `apps/platform`.

## Context

Anyone can propose changes to this repository, and the vote count decides which proposals are reviewed first. It must not be possible to change the server that counts the votes with one of those proposals. It is also a small program that is expected to stay the same, while the game changes continuously.

## Decision

**Votes are split out into [`Juategi/beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes), a private repository.** It contains the Steam sign-in, the count, the database, the deployment and the backups. It does not depend on the packages in this repository.

**It only includes what the board needs.** It serves `/api/pulls`, `/api/pulls/:number/vote`, `/api/steam` and `/api/logout`. The agent API, the server directory and the proposals of phases 6–8 stay in `apps/platform`, which is only used in the `workshop` tests and is not deployed.

**The deployment also serves the game.** The Steam session uses a same-origin cookie, so the game and the votes share an address. The votes repository downloads and builds the game's `main` branch. The two builds are isolated.

**The contract is checked on both sides.** `packages/shared/src/pulls.ts` describes the responses the game expects. The game's tests use a mock server (`apps/client/e2e/votes.mjs`) that validates them. Those of the votes repository open the game from `main` against the real server, with simulated Steam.

## Consequences

- Changing the format of the responses requires updating both repositories, the server first.
- `pulls.ts` is duplicated. The game needs it to read GitHub if the votes server does not respond.
- The game served to players could still send votes on behalf of whoever has a session open. Human review before integrating into `main` remains essential.
