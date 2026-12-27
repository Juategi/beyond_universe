# ADR 0015 — Single-player movement scene

Accepted in phase 12.

## Context

The playable version must let you observe and control a human in third person, without tools, challenges, interactive objects or sound. There are saved worlds and tests of earlier systems that are worth keeping.

## Decision

The client enters `Player` and creates a surface and a spawn point in memory. The camera follows the human. When moving away from the origin, the shift of the player and the camera matches a multiple of the ground pattern. The panorama from phase 11 is decorative.

The [Quaternius model](../../apps/client/src/assets/CREDITS.md) is included in the client as a local binary glTF. The world only stores a short reference. The engine provides the instance with a skeleton and blends its tracks. The client calculates the walk and run phases from the speed, orients the body and chooses the jump. Havok determines the vertical movement so that the height of the jump is not added twice.

The Windows application loads only the local client, with its own profile, without a file bridge or server processes and with audio output muted. The tests of the legacy client use a separate build with the Vite `workshop` mode. No selector is offered in the interface.

## Consequences

Moving does not read worlds or save revisions. The world format is preserved. The controls are tested with Havok and with Playwright on web and desktop. The graphics tests of the executable cover automatic mode and WebGL2.
