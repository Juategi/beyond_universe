import type { RenderableData, TransformData } from "@universe/plugin-sdk";
import { describe, expect, it } from "vitest";
import { halfHeightOf, isOnPad, padArea } from "./pads.js";

const t = (
  position: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
): TransformData => ({
  position,
  rotation: [0, 0, 0, 1],
  scale,
});
const r = (shape: RenderableData["shape"]): RenderableData => ({
  shape,
  material: { color: "#ffffff", style: "standard", opacity: 1 },
  visible: true,
});

describe("jump area", () => {
  it("uses the scaled cylinder", () => {
    const area = padArea(t([2, 0.1, 3], [2, 1, 1]), r({ kind: "cylinder", height: 0.2, diameter: 1.8 }));
    expect(area).toEqual({ x: 2, z: 3, top: 0.2, radius: 1.8 });
  });

  it("detects feet on the top face, not beside it or well above it", () => {
    const area = padArea(t([0, 0.1, 0]), r({ kind: "cylinder", height: 0.2, diameter: 1.8 }));
    expect(isOnPad(area, [0.5, 0.2, 0])).toBe(true);
    expect(isOnPad(area, [0.95, 0.2, 0])).toBe(false);
    expect(isOnPad(area, [0.95, 0.2, 0], 0.2)).toBe(true);
    expect(isOnPad(area, [0, 1.5, 0])).toBe(false);
    expect(isOnPad(area, [0, -0.5, 0])).toBe(false);
  });

  it("computes the base of boxes and spheres", () => {
    expect(halfHeightOf(r({ kind: "box", size: [1, 2, 1] }), 1)).toBe(1);
    expect(halfHeightOf(r({ kind: "sphere", diameter: 1 }), 3)).toBe(1.5);
  });
});
