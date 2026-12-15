import type { World } from "./world.js";

/**
 * - `pre`: una vez por frame, antes de los ticks (muestreo de entrada).
 * - `fixed`: a paso fijo (simulación, física). Es lo que se ejecutará también en el servidor.
 * - `frame`: una vez por frame, después de los ticks (cámara, sincronización de render).
 */
export type SystemPhase = "pre" | "fixed" | "frame";

export interface SystemContext {
  /** Número de tick fijo actual (empieza en 0). */
  tick: number;
  /** Duración del tick fijo en segundos. */
  fixedDt: number;
  /** En la fase `frame`: fracción [0, 1) del siguiente tick ya acumulada, para interpolar. */
  alpha: number;
}

export interface System {
  readonly name: string;
  readonly phase: SystemPhase;
  /** Orden dentro de la fase (menor primero). */
  readonly order?: number;
  update(world: World, dt: number, ctx: SystemContext): void;
  dispose?(): void;
}

/** Órdenes de referencia para los sistemas del núcleo; los plugins se intercalan entre ellos. */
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
  /** Límite de ticks por frame para evitar la «espiral de la muerte» tras una pausa larga. */
  maxTicksPerFrame?: number;
}

export class Scheduler {
  readonly fixedDt: number;
  readonly maxTicksPerFrame: number;
  /** En pausa no se ejecutan ticks fijos (modo edición); `pre` y `frame` siguen funcionando. */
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
      throw new Error(`Sistema duplicado: ${system.name}`);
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

  /** Ejecuta exactamente un tick fijo. */
  tick(): void {
    const ctx: SystemContext = { tick: this.#tick, fixedDt: this.fixedDt, alpha: 0 };
    for (const system of this.#systems) {
      if (system.phase === "fixed") system.update(this.world, this.fixedDt, ctx);
    }
    this.#tick++;
  }

  /** Avanza un frame de `dt` segundos reales: entrada, tantos ticks fijos como toque, y sistemas de frame. */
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
