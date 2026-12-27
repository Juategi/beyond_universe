# ADR 0013 — Desktop client and embedded server

Status: accepted for phase 10.

## Context

Players must be able to open a room from a local world, invite another client and keep their single-player progress separate. The phase 9 server already handles the authoritative simulation, permissions, SQLite and plugin isolation. Its native modules depend on the Node version.

## Decision

Electron loads the client built by Vite from `universe://app/index.html`. The window uses the sandbox, context isolation and a CommonJS preload with specific operations. The main process checks the sender and validates requests with Zod. Only the plugin worker can evaluate the bundle. Platform sessions are kept in a separate partition and their window has no access to the bridge. The recommendations for [Electron security](https://www.electronjs.org/docs/latest/tutorial/security) and [application protocols](https://www.electronjs.org/docs/latest/api/protocol) are followed.

The main process library uses `WorldStore` on top of `FileBackend` and serializes operations. The main process resolves the world identifier in the library or the seeds and checks the trash. The interface never passes paths to the file system. One instance is kept per profile.

The server runs as a Node child process with its own V8. The main process sends the private room configuration and the validated document over IPC. The password is kept out of arguments, addresses and codes. You can choose loopback or an available private IPv4 address. The server reports the assigned port when it finishes starting up, and the host joins through the same protocol as the guest.

## Consequences

- The Windows package includes two runtimes and takes up more space. The CLI and its native dependencies can be reused without recompiling the isolation for Electron.
- The hash of the source document selects a SQLite directory. The first time it is opened, a revision is created, and later ones load the existing progress. Changes to the local content leave the previous copies intact on disk.
- Disconnecting the host lets the guests keep playing. Closing the room, losing the IPC channel or closing the window starts the server shutdown. A forced termination can lose changes made after the last save.
- Steam OpenID depends on a configured platform. The [desktop guide](../DESKTOP.md) details the native features waiting for an App ID.
