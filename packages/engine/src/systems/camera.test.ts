import { afterEach, describe, expect, it } from "vitest";
import { createHeadlessRenderer, type Renderer } from "../renderer.js";
import { FollowCamera } from "./camera.js";

let renderer: Renderer | undefined;
afterEach(() => renderer?.dispose());

function camera(): FollowCamera {
  renderer = createHeadlessRenderer();
  return new FollowCamera(renderer.scene);
}

describe("FollowCamera.setControls", () => {
  it("la sensibilidad 1 deja el giro de serie y una mayor lo acelera", () => {
    const cam = camera();
    cam.setControls({ sensitivity: 1, invertY: false });
    expect(cam.camera.angularSensibilityX).toBe(1000);
    expect(cam.camera.angularSensibilityY).toBe(1000);
    cam.setControls({ sensitivity: 2, invertY: false });
    // En Babylon, un valor menor gira más rápido.
    expect(cam.camera.angularSensibilityX).toBe(500);
  });

  it("invertir el eje vertical solo cambia el signo de Y", () => {
    const cam = camera();
    cam.setControls({ sensitivity: 0.5, invertY: true });
    expect(cam.camera.angularSensibilityX).toBe(2000);
    expect(cam.camera.angularSensibilityY).toBe(-2000);
  });

  it("rechaza sensibilidades no positivas", () => {
    const cam = camera();
    expect(() => cam.setControls({ sensitivity: 0, invertY: false })).toThrow(RangeError);
    expect(() => cam.setControls({ sensitivity: Number.NaN, invertY: false })).toThrow(RangeError);
  });
});
