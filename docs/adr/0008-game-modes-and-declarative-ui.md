# ADR 0008 — Game Modes as plugins with a match lifecycle, and declarative UI

- Status: accepted
- Date: 2026-12-15
- Builds on: [ADR 0003](0003-plugins-data-and-sandbox.md) and [ADR 0007](0007-plugin-sandbox.md)

## Context

The core is neutral (no objectives or scoring), but the game needs matches with rules, victory and an interface of their own. Those matches will be written by the community, so their code runs in the sandbox like that of any plugin and never touches the DOM.

## Decision

- **A Game Mode is a `kind: "gamemode"` plugin** that, besides components, systems and prefabs, declares `rules` (Zod schema) and the lifecycle `onStart`, `onPlayerJoin` / `onPlayerLeave`, `checkVictory` and `onEnd`. It is defined with `defineGameMode`.
- **The world chooses its Game Mode**: `gameMode` (id or `free`) and `rules` in the document, with the Game Mode pinned in the `plugins` lockfile. The host only loads the Game Mode chosen by the world and sends it its rules. The Game Mode itself validates them in the sandbox; if they are not valid, it is not loaded and the match is marked as failed, with the reason.
- **`checkVictory` is called after the systems, on every tick.** The first result ends the match: `{ winners, reason, time?, details? }`. The host validates it and only accepts it from the active Game Mode, once. The match status (`host.match`) is `none`, `running`, `ended` or `failed`.
- **Declarative UI**: a plugin does not draw, it describes. `ctx.ui.setHud(node)` (`ui.hud` capability) and `ctx.ui.setScreen(node)` (`ui.panel`) receive a tree of `text`, `timer`, `progress`, `button`, `list` and `stack` nodes. The host validates it (schema, 5 levels, 128 nodes, texts of 200 characters) and the client draws it with its own components: there is never any plugin HTML.
  - The sandbox only sends the UI when it changes.
  - The stopwatch (`timer`) is expressed in ticks and animated by the client, so the plugin does not have to send the time 60 times per second.
  - Buttons return `onUiAction(ctx, action, playerId)` to the plugin on the next tick. The host only accepts actions from buttons the plugin is showing.
- **`players.read`** gives plugins the player list (id and character entity), and with it the join and leave notifications.
- **Standard final screen**: the client shows the result (victory or end, reason, time, splits) with "Play again", "Keep exploring" and "Menu". A Game Mode can add its own screen.
- **Play again** reloads the world as it was opened: a new worker and clean state, without depending on the Game Mode knowing how to restart itself.

## Consequences

- The same match will work on the dedicated server (Phase 9): the lifecycle and the UI already go through messages, and `players.read` prepares for multiplayer.
- The first Game Mode, `checkpoint-race`, has its race logic as a pure function with its own tests. It needed `world.write:any` to hold the player in place during the countdown (only Game Modes receive it) and a new shape component in the core, the torus, for the rings.
- The reply to a tick is applied in the next one, so the UI and the result arrive 16 ms late. In races, time is measured in ticks inside the Game Mode, so it is not affected.
- Pending: screens with forms (text input), UI styles or positions chosen by the plugin, and multiplayer matches with more than one real player (Phase 9).
