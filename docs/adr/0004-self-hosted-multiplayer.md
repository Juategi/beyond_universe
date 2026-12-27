# ADR 0004 — Multiplayer on servers hosted by players

- Status: accepted
- Date: 2026-12-15

## Context

We are not going to operate centralized game infrastructure. Players host their own servers and decide whether they are private or public and their capacity.

## Decision

- Self-contained dedicated server (`apps/dedicated-server`): Node + Colyseus + `NullEngine` + Havok + SQLite. No Postgres or Redis for the operator.
- Distributed as a CLI (`universe-server`), a Docker image and a server embedded in the Electron app ("Host game").
- Configuration in `server.yaml`: visibility (`private` | `unlisted` | `public`), password, capacity, tick rate, world, Game Mode, plugins, authentication, admins, whitelist, backups.
- A public server cannot use `auth: none`.
- Steam-only identity ([ADR 0009](0009-steam-only-accounts.md)): tokens signed by the platform with the SteamID as subject, verifiable offline, and Steam session tickets once there is an App ID. Admins and whitelist by SteamID64.
- The platform only maintains a directory of public servers (heartbeat), without carrying game traffic.
- Multiplayer worlds are saved on the operator's server. A backup is mandatory before updating.

## Consequences

- The cost of our own infrastructure does not scale with the number of connected players.
- The client's safety against unknown servers depends on the plugin sandbox (ADR 0003).
- Connectivity: direct connection with an open port in the MVP; Steam Datagram Relay later on.
- Version fragmentation: the client checks protocol compatibility before connecting.
