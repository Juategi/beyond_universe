import { describe, expect, it } from "vitest";
import { Scheduler, World, type System } from "./index.js";

function recorder(name: string, phase: System["phase"], order: number, log: string[]): System {
  return { name, phase, order, update: () => log.push(name) };
}

describe("Scheduler", () => {
  it("runs fixed ticks according to the accumulated time", () => {
    const s = new Scheduler(new World(), { fixedDt: 0.1 });
    expect(s.frame(0.05)).toBe(0);
    expect(s.frame(0.05)).toBe(1);
    expect(s.frame(0.25)).toBe(2);
    expect(s.tickCount).toBe(3);
  });

  it("limits ticks per frame after a long pause", () => {
    const s = new Scheduler(new World(), { fixedDt: 0.1, maxTicksPerFrame: 3 });
    expect(s.frame(10)).toBe(3);
    expect(s.frame(0)).toBe(1);
  });

  it("respects phases and order", () => {
    const log: string[] = [];
    const s = new Scheduler(new World(), { fixedDt: 0.1 });
    s.add(recorder("render", "frame", 500, log))
      .add(recorder("physics", "fixed", 200, log))
      .add(recorder("gameplay", "fixed", 100, log))
      .add(recorder("input", "pre", 0, log));
    s.frame(0.1);
    expect(log).toEqual(["input", "gameplay", "physics", "render"]);
  });

  it("rejects duplicate systems", () => {
    const s = new Scheduler(new World());
    s.add(recorder("a", "fixed", 0, []));
    expect(() => s.add(recorder("a", "fixed", 0, []))).toThrow();
  });
});
