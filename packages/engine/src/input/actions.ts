import { defineResource } from "../ecs/resource.js";

/**
 * Intención de un jugador en un instante. Es lo que un cliente enviará al servidor en multijugador,
 * por eso no contiene teclas sino acciones abstractas.
 */
export interface PlayerInput {
  /** x: derecha (+) / izquierda (−) · y: adelante (+) / atrás (−). Longitud ≤ 1. */
  move: { x: number; y: number };
  jump: boolean;
  sprint: boolean;
  /** Orientación horizontal de la vista en radianes (0 = +Z). Define qué es «adelante». */
  yaw: number;
}

export const LOCAL_PLAYER = "local";

export function emptyInput(): PlayerInput {
  return { move: { x: 0, y: 0 }, jump: false, sprint: false, yaw: 0 };
}

/** Entrada actual de cada jugador (playerId → entrada). */
export const PlayerInputs = defineResource<Map<string, PlayerInput>>("core:playerInputs");

export type InputAction = "forward" | "back" | "left" | "right" | "jump" | "sprint";
export type KeyBindings = Record<InputAction, string[]>;

/** Asignación por `KeyboardEvent.code` (posición física: en AZERTY, WASD sigue en el mismo sitio). */
export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  jump: ["Space"],
  sprint: ["ShiftLeft", "ShiftRight"],
};

/** true si el evento ocurre mientras se escribe en un campo de texto (no debe mover al personaje). */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el || typeof el.tagName !== "string") return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable === true;
}

/** Convierte el estado de las teclas en acciones. */
export class KeyboardInput {
  #queuedJump = false;
  readonly #pressed = new Set<string>();
  readonly #onDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (this.#isBound(e.code)) {
      // Una pulsación breve puede empezar y terminar entre dos pasos de física.
      if (!e.repeat && this.bindings.jump.includes(e.code)) this.#queuedJump = true;
      this.#pressed.add(e.code);
      e.preventDefault();
    }
  };
  readonly #onUp = (e: KeyboardEvent) => this.#pressed.delete(e.code);
  readonly #onBlur = () => {
    this.#queuedJump = false;
    this.#pressed.clear();
  };

  constructor(
    private readonly target: Window,
    private readonly bindings: KeyBindings = DEFAULT_KEY_BINDINGS,
  ) {
    target.addEventListener("keydown", this.#onDown);
    target.addEventListener("keyup", this.#onUp);
    target.addEventListener("blur", this.#onBlur);
  }

  read(): Omit<PlayerInput, "yaw"> {
    const on = (a: InputAction) => this.bindings[a].some((code) => this.#pressed.has(code));
    let x = (on("right") ? 1 : 0) - (on("left") ? 1 : 0);
    let y = (on("forward") ? 1 : 0) - (on("back") ? 1 : 0);
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    const jump = this.#queuedJump || on("jump");
    this.#queuedJump = false;
    return { move: { x, y }, jump, sprint: on("sprint") };
  }

  #isBound(code: string): boolean {
    return Object.values(this.bindings).some((codes) => codes.includes(code));
  }

  dispose(): void {
    this.target.removeEventListener("keydown", this.#onDown);
    this.target.removeEventListener("keyup", this.#onUp);
    this.target.removeEventListener("blur", this.#onBlur);
    this.#onBlur();
  }
}
