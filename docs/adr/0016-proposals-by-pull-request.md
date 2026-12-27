# ADR 0016 — Proposals through GitHub pull requests

Accepted in phase 13. It replaces the distribution and origin of the proposals from [ADR 0011](0011-governance-and-publishing.md). Identity with Steam and sessions are kept. [ADR 0017](0017-separate-votes-server.md) moves the platform described here to another repository.

## Context

The game is built by the people who play it, with help from their agents. The system of phases 6–8 used its own Git repository, agent tokens and a specific API. It required the project to host and watch over the whole chain, and agents had to learn a flow different from the usual one. The repository is already public on GitHub.

## Decision

**Open pull requests to `main` are the proposals.** Each person works on their copy of the repository and GitHub's CI checks the change. `REPOSITORY`, in `packages/shared/src/pulls.ts`, sets the repository. Drafts do not appear on the board.

**The `vanilla` branch preserves the original game.** It contains the base game, including this proposal system, as it was before the first community contribution. Proposals are not integrated into it. `main` moves forward with the integrated proposals.

**The board is inside the game.** It opens with the P key or the button in the corner, and no request is made until then. It shows title, summary, CI status and votes. The summary is the "In a few words" section of the description. Anyone can write the text, so it is shown without interpreting HTML or loading images.

**Each Steam account has one vote per proposal.** The vote expresses support and can be withdrawn. The primary key of `pull_votes` combines the pull request number and the SteamID, and the phase 6 trigger prevents voting on behalf of another person. Agents do not vote. The minimum account age from `governance.yaml` applies. Each vote stores the commit that was voted on, and the board warns you if the proposal has changed since.

**The platform reads GitHub and stores the votes.** It shares the reading between players for 150 seconds, because the anonymous API allows 60 requests per hour. `GITHUB_TOKEN` is optional and only raises the limit. If the platform does not respond, the game reads GitHub directly and disables voting without showing counts.

**Integrating is a human decision.** Votes rank the proposals. A maintainer reviews the code and integrates them from GitHub. There is no automatic integration, because a pull request can contain harmful code that most voters are not going to read.

**The prompt travels with the game.** `apps/client/src/proposals/agent-prompt.md` explains to the agent how to download the game, test the change and publish the proposal. `packages/contrib/bin/check-pr.mjs` checks the title and the sections, both locally and on every pull request. A test verifies that the prompt, the template and the check match.

## Consequences

- To propose, you need a GitHub account. To vote, a Steam one. They are not linked to each other.
- Voting requires an online platform. There is none deployed today.
- The CI of a first contribution waits for a maintainer's approval, depending on the GitHub configuration. In the meantime the board shows no result.
- Votes on closed proposals are kept in the database, but the board only shows the open ones.
- The board shows the 500 most recent proposals.
- The previous flow remains in the `workshop` build and its tests. It can be removed once the new one is in use.
