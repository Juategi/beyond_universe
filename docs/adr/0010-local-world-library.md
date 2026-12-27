# ADR 0010 — Local world library with a trash

- Status: accepted
- Date: 2026-12-20

## Context

Until Phase 4 the client had two fixed world spaces (`genesis` and `circuito`), and importing a `.world` loaded it into the current space. Phase 5 calls for a local world selector: creating, renaming, duplicating, importing and removing worlds. Rule 5 of `AGENTS.md` ("do not delete or overwrite world data") clashes with a normal delete button. In addition, the menu must not download Babylon (~2.9 MB) just to list worlds.

## Decision

- **`WorldLibrary`** (`apps/client/src/library/`) builds on `WorldStore` (ADR 0006) and does not change its format. The list combines the saved worlds with the seed worlds that have not been saved yet, which are shown as "original · not saved". The earlier `genesis` and `circuito` spaces are still those same worlds, so nothing needs to be migrated (`circuito` was later renamed to `circuit`, and worlds saved under the old id keep their template).
- **Templates**: a new world is a copy of a seed world with its own id, derived from the name (lowercase, no accents, with hyphens and a `-2`, `-3`… suffix if it already exists). Every change in the library (create, rename, duplicate, import) creates a new revision with a note. None of them overwrites revisions.
- **Metadata** in the `library/meta` key of the same backend: the original template of each world (for "Reset") and the date it went to the trash. It is validated with Zod. If it is damaged, it is ignored: the worlds still appear (at most, they leave the trash) and no world is ever lost.
- **Two-step trash**: "Trash" only marks the world, which stays complete with its revisions and can be restored or exported. "Delete forever" only exists inside the trash, asks for confirmation and warns that it cannot be undone. `purge` refuses to delete a world that is not in the trash.
- **Importing from the menu** always adds a new world; if the id already exists, it gets a different one. Importing inside a world still creates a new revision of that world.
- **An imported world has no original version**: "Reset" is disabled and the history is used instead.
- **`@universe/engine/storage`**: a lightweight engine entry point with `WorldStore`, the backends and `parseWorldDocument`, without Babylon or Havok. A test walks through its imports to guarantee it. The menu only loads React, Zod and the seeds; the engine is downloaded when you press PLAY.

## Consequences

- Deleting a world requires two deliberate actions, and it can be undone until the second one.
- The space taken up by worlds in the trash is not freed until they are permanently deleted.
- A seed world that is deleted completely appears again as an unsaved original: it works like a full "reset".
- The dedicated server (Phase 9) and the desktop app (Phase 10) can reuse `WorldLibrary` with another backend (files or SQLite).
