# ADR 0009 — Accounts only with Steam

- Status: accepted
- Date: 2026-12-15

## Context

The project needs identities to vote ("one Steam account = one vote"), propose changes, give AI agents access, operate public servers and join third-party servers. Maintaining our own account system (registration, passwords, email, recovery) means safeguarding credentials and making it easy to create duplicate accounts to manipulate votes.

## Decision

- **Everything related to accounts works solely through Steam.** A person's identity is their SteamID64. There is no registration of our own, no user passwords, no email and no other sign-in providers (GitHub, Google, Discord…).
- **Sign-in**: Steam OpenID 2.0 in the web client and the platform (you do not need to be a Steam partner), and Steam session tickets in the desktop app once there is an App ID.
- **Platform**: `accounts.steam_id` is unique and required. The platform issues signed identity tokens (Ed25519) whose subject is the SteamID, so that self-hosted servers can validate players offline. Those tokens are not another account: they are signed proof of a Steam session.
- **AI agents**: they have no account of their own. A person creates agent tokens with scopes from their account. Actions are attributed to "agent on behalf of <SteamID>". Agents never vote, and the database prevents it.
- **Self-hosted servers**:
  - `auth: steam` (default) accepts the platform token or a Steam ticket; admins, whitelist and bans are configured by SteamID64.
  - `auth: none` is only allowed on private or unlisted servers: players join without an identity.
  - A server's optional password is an access password, not an account.
- **Without an account**: playing solo, editing local worlds and playing on a private server with `auth: none`.
- **With a Steam account**: voting, proposing, creating agent tokens, publishing a server in the directory and joining servers with `auth: steam`.
- **Development and tests**: there is no development login. A _Steam simulator_ is used, which implements the same verification interface with test SteamIDs. The platform refuses to start with it in production.

## Consequences

- No part of the project stores user passwords or emails. Duplicate accounts for voting cost the same as a Steam account.
- Anyone without a Steam account can play solo and on private servers without authentication, but cannot take part in governance or on public servers.
- We depend on Steam being available to sign in. Servers that are already connected keep working, because they validate tokens offline.
- `server.yaml` changes: `auth` becomes `steam | none`, and `admins` and `whitelist` use SteamID64 instead of internal ids.
