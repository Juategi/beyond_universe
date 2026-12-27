import type { World } from "./world.js";

/**
 * - `pre`: once per frame, before the ticks (input sampling).
 * - `fixed`: at a fixed step (simulation, physics). This is what will also run on the server.
 * - `frame`: once per frame, after the ticks (camera, render sync).
 */
export type SystemPhase = "pre" | "fixed" | "frame";

export interface SystemContext {
  /** Current fixed tick number (starts at 0). */
  tick: number;
  /** Duration of the fixed tick in seconds. */
  fixedDt: number;
  /** In the `frame` phase: fraction [0, 1) of the next tick already accumulated, for interpolation. */
  alpha: number;
}

export interface System {
  readonly name: string;
  readonly phase: SystemPhase;
  /** Order within the phase (lowest first). */
  readonly order?: number;
  update(world: World, dt: number, ctx: SystemContext): void;
  dispose?(): void;
}

/** Reference orders for the core systems; plugins slot in between them. */
export const SystemOrder = {
  input: 0,
  gameplay: 100,
  physics: 200,
  postPhysics: 300,
  camera: 400,
  render: 500,
} as const;

export interface SchedulerOptions {
  fixedDt?: number;
  /** Limit of ticks per frame to avoid the "spiral of death" after a long pause. */
  maxTicksPerFrame?: number;
}

export class Scheduler {
  readonly fixedDt: number;
  readonly maxTicksPerFrame: number;
  /** While paused no fixed ticks run (edit mode); `pre` and `frame` keep working. */
  paused = false;
  #systems: System[] = [];
  #accumulator = 0;
  #tick = 0;

  constructor(
    readonly world: World,
    options: SchedulerOptions = {},
  ) {
    this.fixedDt = options.fixedDt ?? 1 / 60;
    this.maxTicksPerFrame = options.maxTicksPerFrame ?? 5;
  }

  get tickCount(): number {
    return this.#tick;
  }

  add(system: System): this {
    if (this.#systems.some((s) => s.name === system.name))
      throw new Error(`Duplicate system: ${system.name}`);
    this.#systems.push(system);
    this.#systems.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return this;
  }

  remove(name: string): void {
    const system = this.#systems.find((s) => s.name === name);
    if (!system) return;
    system.dispose?.();
    this.#systems = this.#systems.filter((s) => s !== system);
  }

  systems(phase?: SystemPhase): readonly System[] {
    return phase ? this.#systems.filter((s) => s.phase === phase) : this.#systems;
  }

  /** Runs exactly one fixed tick. */
  tick(): void {
    const ctx: SystemContext = { tick: this.#tick, fixedDt: this.fixedDt, alpha: 0 };
    for (const system of this.#systems) {
      if (system.phase === "fixed") system.update(this.world, this.fixedDt, ctx);
    }
    this.#tick++;
  }

  /** Advances one frame of `dt` real seconds: input, as many fixed ticks as are due, and frame systems. */
  frame(dt: number): number {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const base: SystemContext = { tick: this.#tick, fixedDt: this.fixedDt, alpha: 0 };
    for (const system of this.#systems) if (system.phase === "pre") system.update(this.world, safeDt, base);

    this.#accumulator = this.paused ? 0 : this.#accumulator + safeDt;
    let ticks = 0;
    while (this.#accumulator >= this.fixedDt - 1e-9 && ticks < this.maxTicksPerFrame) {
      this.tick();
      this.#accumulator -= this.fixedDt;
      ticks++;
    }
    if (ticks === this.maxTicksPerFrame) this.#accumulator = Math.min(this.#accumulator, this.fixedDt);

    const ctx: SystemContext = {
      tick: this.#tick,
      fixedDt: this.fixedDt,
      alpha: this.#accumulator / this.fixedDt,
    };
    for (const system of this.#systems) if (system.phase === "frame") system.update(this.world, safeDt, ctx);
    return ticks;
  }

  dispose(): void {
    for (const system of this.#systems) system.dispose?.();
    this.#systems = [];
  }
}
