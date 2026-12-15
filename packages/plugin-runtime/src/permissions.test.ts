import { describe, expect, it } from "vitest";
import { evaluatePermissions } from "./index.js";

describe("evaluatePermissions", () => {
  it("concede lo que pide un plugin de sistema", () => {
    const d = evaluatePermissions({ kind: "system", permissions: ["world.read", "physics.impulse"] });
    expect(d.granted).toEqual(["world.read", "physics.impulse"]);
    expect(d.denied).toEqual([]);
  });

  it("deniega world.write:any a quien no es Game Mode", () => {
    const d = evaluatePermissions({ kind: "system", permissions: ["world.write:any"] });
    expect(d.granted).toEqual([]);
    expect(d.denied[0]?.capability).toBe("world.write:any");
  });

  it("permite world.write:any a un Game Mode", () => {
    const d = evaluatePermissions({ kind: "gamemode", permissions: ["world.write:any"] });
    expect(d.granted).toEqual(["world.write:any"]);
  });

  it("respeta las capacidades que el usuario no acepta", () => {
    const d = evaluatePermissions(
      { kind: "system", permissions: ["world.read", "net.broadcast"] },
      new Set(["world.read"]),
    );
    expect(d.granted).toEqual(["world.read"]);
    expect(d.denied.map((x) => x.capability)).toEqual(["net.broadcast"]);
  });
});
