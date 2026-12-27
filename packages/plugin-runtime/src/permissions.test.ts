import { describe, expect, it } from "vitest";
import { evaluatePermissions } from "./index.js";

describe("evaluatePermissions", () => {
  it("grants what a system plugin requests", () => {
    const d = evaluatePermissions({ kind: "system", permissions: ["world.read", "physics.impulse"] });
    expect(d.granted).toEqual(["world.read", "physics.impulse"]);
    expect(d.denied).toEqual([]);
  });

  it("denies world.write:any to anything that is not a Game Mode", () => {
    const d = evaluatePermissions({ kind: "system", permissions: ["world.write:any"] });
    expect(d.granted).toEqual([]);
    expect(d.denied[0]?.capability).toBe("world.write:any");
  });

  it("allows world.write:any for a Game Mode", () => {
    const d = evaluatePermissions({ kind: "gamemode", permissions: ["world.write:any"] });
    expect(d.granted).toEqual(["world.write:any"]);
  });

  it("respects the capabilities the user does not accept", () => {
    const d = evaluatePermissions(
      { kind: "system", permissions: ["world.read", "net.broadcast"] },
      new Set(["world.read"]),
    );
    expect(d.granted).toEqual(["world.read"]);
    expect(d.denied.map((x) => x.capability)).toEqual(["net.broadcast"]);
  });
});
