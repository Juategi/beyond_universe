import { afterEach, describe, expect, it } from "vitest";
import { createHeadlessRenderer, type Renderer } from "../renderer.js";
import { World } from "../ecs/world.js";
import { Transform, createCoreRegistry } from "../components/core.js";
import { FollowCamera } from "./camera.js";

let renderer: Renderer | undefined;
afterEach(() => renderer?.dispose());

function camera(): FollowCamera {
  renderer = createHeadlessRenderer();
  return new FollowCamera(renderer.scene);
}

it("keeps the zoom and direction when following the player", () => {
  const follow = camera();
  const world = new World(createCoreRegistry());
  follow.target = world.create();
  const transform = world.add(follow.target, Transform, { position: [0, 1, 0] });
  const { camera: orbit } = follow;
  orbit.radius = 6;
  const { alpha, beta, radius } = orbit;
  follow.update(world, 1);
  transform.position = [4, 2, 12];
  follow.update(world, 1);
  expect(orbit.target.z).toBeCloseTo(12);
  expect(orbit.radius).toBe(radius);
  expect(orbit.alpha).toBe(alpha);
  expect(orbit.beta).toBe(beta);
});

describe("FollowCamera.setControls", () => {
  it("sensitivity 1 keeps the default rotation and a higher one speeds it up", () => {
    const cam = camera();
    cam.setControls({ sensitivity: 1, invertY: false });
    expect(cam.camera.angularSensibilityX).toBe(1000);
    expect(cam.camera.angularSensibilityY).toBe(1000);
    cam.setControls({ sensitivity: 2, invertY: false });
    // In Babylon, a lower value rotates faster.
    expect(cam.camera.angularSensibilityX).toBe(500);
  });

  it("inverting the vertical axis only changes the sign of Y", () => {
    const cam = camera();
    cam.setControls({ sensitivity: 0.5, invertY: true });
    expect(cam.camera.angularSensibilityX).toBe(2000);
    expect(cam.camera.angularSensibilityY).toBe(-2000);
  });

  it("rejects non-positive sensitivities", () => {
    const cam = camera();
    expect(() => cam.setControls({ sensitivity: 0, invertY: false })).toThrow(RangeError);
    expect(() => cam.setControls({ sensitivity: Number.NaN, invertY: false })).toThrow(RangeError);
  });
});
