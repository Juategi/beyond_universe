# How to propose a change

Universe is built by the people who play it. Each proposal is a pull request to `main`. Open ones appear on the game's board and everyone votes for the ones they like.

## Language

English is the only language accepted in this repository. That covers code, identifiers, comments, tests, the interface, documentation, commits, and the title and description of the pull request.

## With an AI agent

1. Open the game and press **P**.
2. In **Create mine**, write your idea and press **Copy the prompt**.
3. Paste it into an agent that can use your computer, such as Claude Code or Codex.

The agent downloads the game, makes the change with you and publishes the pull request when you give the go-ahead. The full text is in [agent-prompt.md](apps/client/src/proposals/agent-prompt.md).

## On your own

1. Fork the repository and create a branch from `main`.
2. Read [AGENTS.md](AGENTS.md), make the change with its tests and run `pnpm check`.
3. Open the pull request to `main` and fill in the template. Do not leave it as a draft, because it would not appear on the board.

## The title and the summary

Most people vote after reading only that.

- **Title.** Between 15 and 90 characters. Say what players will notice, without prefixes such as `feat:`. For example, "Gentle rain that wets the ground every few minutes".
- **In a few words.** Between 40 and 280 characters, with no technical terms.

GitHub checks both on every pull request. You can also do it before publishing.

```sh
node packages/contrib/bin/check-pr.mjs "Proposal title" description.md
```

## How it reaches the game

Proposals are sorted by votes. A maintainer reviews the code of the most voted ones and merges them into `main` if they pass the checks. Votes are a guide, but they do not merge anything on their own.

The `vanilla` branch keeps the original game, without contributions, and accepts no changes. The reasoning is in [ADR 0016](docs/adr/0016-proposals-by-pull-request.md).

## Trying the board locally

The votes server is in another repository and is not modified through proposals ([ADR 0017](docs/adr/0017-separate-votes-server.md)). To develop the board there is a fake one, with two made-up proposals and simulated Steam. It stores nothing.

```sh
pnpm build
pnpm --filter @universe/client votes
```

In another terminal run `pnpm dev`, open http://localhost:5173 and press **P**.
