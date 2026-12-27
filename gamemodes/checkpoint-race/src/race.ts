import type { Vec3 } from "@universe/plugin-sdk";

export interface Checkpoint {
  id: number;
  order: number;
  position: Vec3;
  radius: number;
}

export type Phase = "countdown" | "racing" | "finished" | "timeout";

/** A player's progress. Times are stored in ticks so they do not depend on the real clock. */
export interface RaceState {
  phase: Phase;
  /** Tick at which the race starts (or started). */
  startTick: number;
  finishTick?: number;
  /** Index of the next ring in race order. */
  next: number;
  lap: number;
  /** Tick at which each ring was passed. */
  splits: number[];
}

export interface RaceRules {
  laps: number;
  countdown: number;
  timeLimit: number;
}

/** Rings in race order (by `order`, and by id if tied). */
export function sortCheckpoints(list: Checkpoint[]): Checkpoint[] {
  return [...list].sort((a, b) => a.order - b.order || a.id - b.id);
}

export function newRace(startTick: number): RaceState {
  return { phase: "countdown", startTick, next: 0, lap: 0, splits: [] };
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Advances a player's state by one tick. It is a pure function: same input, same result
 * (so it can run identically on the client and on the server).
 */
export function step(
  state: RaceState,
  position: Vec3,
  checkpoints: Checkpoint[],
  rules: RaceRules,
  tick: number,
  fixedDt: number,
): RaceState {
  if (state.phase === "finished" || state.phase === "timeout") return state;
  if (state.phase === "countdown") {
    if (tick < state.startTick) return state;
    state = { ...state, phase: "racing" };
  }
  if (checkpoints.length === 0) return state;
  if (rules.timeLimit > 0 && (tick - state.startTick) * fixedDt > rules.timeLimit)
    return { ...state, phase: "timeout", finishTick: tick };

  const target = checkpoints[state.next]!;
  if (distance(position, target.position) > target.radius) return state;

  const splits = [...state.splits, tick];
  let next = state.next + 1;
  let lap = state.lap;
  if (next >= checkpoints.length) {
    next = 0;
    lap++;
  }
  if (lap >= rules.laps) return { ...state, phase: "finished", finishTick: tick, next, lap, splits };
  return { ...state, next, lap, splits };
}

/** `m:ss.cc` */
export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const minutes = Math.floor(s / 60);
  const rest = s - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
}
