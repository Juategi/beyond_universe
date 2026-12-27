import { describe, expect, it } from "vitest";
import { formatTime, newRace, sortCheckpoints, step, type Checkpoint } from "./race.js";

const cps: Checkpoint[] = sortCheckpoints([
  { id: 3, order: 2, position: [0, 0, 20], radius: 2 },
  { id: 1, order: 0, position: [0, 0, 0], radius: 2 },
  { id: 2, order: 1, position: [0, 0, 10], radius: 2 },
]);
const rules = { laps: 1, countdown: 3, timeLimit: 0 };
const dt = 1 / 60;

describe("race logic", () => {
  it("sorts the rings by order and breaks ties by id", () => {
    expect(cps.map((c) => c.id)).toEqual([1, 2, 3]);
  });

  it("does not start until the countdown ends", () => {
    const s = step(newRace(180), [0, 0, 0], cps, rules, 100, dt);
    expect(s.phase).toBe("countdown");
    expect(step(s, [0, 0, 0], cps, rules, 180, dt)).toMatchObject({
      phase: "racing",
      next: 1,
      splits: [180],
    });
  });

  it("only rings in order count, and it ends at the last one", () => {
    let s = newRace(0);
    s = step(s, [0, 0, 20], cps, rules, 10, dt); // the last one too early: does not count
    expect(s).toMatchObject({ phase: "racing", next: 0, splits: [] });
    s = step(s, [0, 1, 0], cps, rules, 20, dt);
    s = step(s, [1, 0, 10], cps, rules, 30, dt);
    s = step(s, [0, 0, 21.5], cps, rules, 40, dt);
    expect(s).toMatchObject({ phase: "finished", finishTick: 40, splits: [20, 30, 40] });
    expect(step(s, [0, 0, 0], cps, rules, 50, dt)).toBe(s);
  });

  it("with several laps the circuit must be repeated", () => {
    let s = newRace(0);
    const two = { ...rules, laps: 2 };
    for (const [i, z] of [0, 10, 20, 0, 10].entries()) s = step(s, [0, 0, z], cps, two, i + 1, dt);
    expect(s).toMatchObject({ phase: "racing", lap: 1, next: 2 });
    s = step(s, [0, 0, 20], cps, two, 9, dt);
    expect(s.phase).toBe("finished");
  });

  it("the time limit runs out", () => {
    const s = step(newRace(0), [50, 0, 0], cps, { ...rules, timeLimit: 1 }, 61, dt);
    expect(s).toMatchObject({ phase: "timeout", finishTick: 61 });
  });

  it("formats times as m:ss.cc", () => {
    expect(formatTime(0)).toBe("0:00.00");
    expect(formatTime(65.432)).toBe("1:05.43");
  });
});
