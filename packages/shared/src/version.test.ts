import { describe, expect, it } from "vitest";
import { isCompatible, parseVersion } from "./index.js";

describe("parseVersion", () => {
  it("parsea versiones semver", () => {
    expect(parseVersion("1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(parseVersion("0.1.0-beta.1")).toEqual({ major: 0, minor: 1, patch: 0 });
  });

  it("rechaza versiones mal formadas", () => {
    expect(() => parseVersion("1.2")).toThrow();
    expect(() => parseVersion("latest")).toThrow();
  });
});

describe("isCompatible", () => {
  it("en 0.x exige el mismo minor", () => {
    expect(isCompatible("0.1.0", "0.1.9")).toBe(true);
    expect(isCompatible("0.1.0", "0.2.0")).toBe(false);
  });

  it("a partir de 1.0 exige el mismo major", () => {
    expect(isCompatible("1.0.0", "1.4.2")).toBe(true);
    expect(isCompatible("1.0.0", "2.0.0")).toBe(false);
  });
});
