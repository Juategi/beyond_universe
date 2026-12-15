import type { Vec3 } from "@universe/plugin-sdk";

export interface Checkpoint {
  id: number;
  order: number;
  position: Vec3;
  radius: number;
}

export type Phase = "countdown" | "racing" | "finished" | "timeout";

/** Progreso de un jugador. Los tiempos se guardan en ticks para que no dependan del reloj real. */
export interface RaceState {
  phase: Phase;
  /** Tick en el que empieza (o empezó) la carrera. */
  startTick: number;
  finishTick?: number;
  /** Índice del siguiente anillo en el orden de la carrera. */
  next: number;
  lap: number;
  /** Tick en el que se pasó cada anillo. */
  splits: number[];
}

export interface RaceRules {
  laps: number;
  countdown: number;
  timeLimit: number;
}

/** Anillos en orden de carrera (por `order`, y por id si empatan). */
export function sortCheckpoints(list: Checkpoint[]): Checkpoint[] {
  return [...list].sort((a, b) => a.order - b.order || a.id - b.id);
}

export function newRace(startTick: number): RaceState {
  return { phase: "countdown", startTick, next: 0, lap: 0, splits: [] };
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Avanza el estado de un jugador un tick. Es una función pura: misma entrada, mismo resultado
 * (lo que permite ejecutarla igual en el cliente y en el servidor).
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
