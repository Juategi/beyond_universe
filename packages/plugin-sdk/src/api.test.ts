import { describe, expect, it } from "vitest";
import { CapabilityError, component, definePlugin, defineSystem, z } from "./index.js";

describe("plugin API", () => {
  it("definePlugin returns the definition as is", () => {
    const JumpPad = component(z.object({ force: z.number().default(12) }));
    const system = defineSystem({ name: "s", queries: { pads: ["x:JumpPad"] }, onTick() {} });
    const def = definePlugin({ components: { JumpPad }, systems: [system] });
    expect(def.components.JumpPad.version).toBe(1);
    expect(def.systems[0]?.queries.pads).toEqual(["x:JumpPad"]);
  });

  it("validates the component version", () => {
    expect(() => component(z.object({}), { version: 0 })).toThrow();
    expect(component(z.object({}), { version: 3 }).version).toBe(3);
  });

  it("CapabilityError names the missing capability", () => {
    expect(new CapabilityError("physics.impulse").message).toBe("Missing capability physics.impulse");
    expect(new CapabilityError(["world.write:own", "world.write:any"]).message).toContain(" or ");
  });
});

describe("Game Modes and UI", () => {
  it("defineGameMode keeps the rules and match lifecycle", async () => {
    const { defineGameMode, ui } = await import("./index.js");
    const mode = defineGameMode({
      rules: z.object({ laps: z.number().int().default(1) }),
      onStart(_ctx, rules) {
        expect(rules.laps).toBe(1);
      },
      checkVictory: () => ({ winners: ["local"], reason: "finish" }),
    });
    expect(mode.rules?.parse({})).toEqual({ laps: 1 });
    expect(ui.row(ui.text("a"), ui.timer(10))).toEqual({
      type: "stack",
      direction: "row",
      children: [
        { type: "text", text: "a" },
        { type: "timer", since: 10 },
      ],
    });
  });
});
