# ADR 0014 — Visual environment per client

Status: accepted for phase 11.

## Context

The original grid does not receive shadows. Genesis, Circuit and saved worlds must be able to use the new lighting with the existing components and settings. The dedicated server shares the runtime with the client and works without a display.

## Decision

The engine builds the panorama and the surface textures once per scene with Canvas 2D and loads them into Babylon as dynamic textures. The materials of boxes with a grid use per-face texture coordinates, standard lighting and emissive lines. Textures are shared per drawing, even if the color changes. glTF models keep their own materials.

The sun uses a single 48-meter orthographic shadow map that follows the camera target. Its center is aligned with the pixels of the map to reduce flickering. Only visible, opaque meshes are registered, and they are removed when destroyed. The sky stays centered on the camera and is left out of selection and physics.

Each client chooses the shadow quality and whether to enable the sky and fog. These settings are read when entering a world. They are not sent over the network or added to the document. The world's sky color and intensities are kept as rendering inputs. The server and the tests with `NullEngine` skip the panorama, the fog, the drawn textures and the shadow map.

## Consequences

The scene works without downloading external resources. The sky represents a fixed dawn. The mountains are part of the background. The shadow projection fades out at the edges of the map and may omit open, single-sided surfaces. Curved primitives with a grid material keep the Babylon material without receiving shadows. The desktop graphics tests complement the tests without a GPU.
