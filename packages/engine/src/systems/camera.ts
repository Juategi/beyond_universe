import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { Scene } from "@babylonjs/core/scene.js";
import { Transform } from "../components/core.js";
import type { Entity } from "../ecs/component.js";
import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";
import { LOCAL_PLAYER, PlayerInputs } from "../input/actions.js";
import { moveDirection } from "./character.js";

/** Valor de serie de `angularSensibility` en `ArcRotateCamera` (más alto = giro más lento). */
const BASE_ANGULAR_SENSIBILITY = 1000;

export interface CameraControls {
  sensitivity: number;
  invertY: boolean;
}

/**
 * Cámara en tercera persona que sigue a una entidad. El jugador la orbita arrastrando el ratón
 * y hace zoom con la rueda. Expone `yaw` para que «adelante» sea hacia donde mira la cámara.
 */
export class FollowCamera implements System {
  readonly name = "core:follow-camera";
  readonly phase = "frame" as const;
  readonly order = SystemOrder.camera;
  readonly camera: ArcRotateCamera;
  target: Entity | null = null;
  /** Sin objetivo: la entrada de movimiento desplaza el punto que mira la cámara (modo edición). */
  freeFly = false;
  targetOffset = 0.6;
  #smoothed: Vector3 | null = null;

  constructor(scene: Scene, canvas?: HTMLCanvasElement) {
    this.camera = new ArcRotateCamera("camera", -Math.PI / 2, 1.43, 9, new Vector3(0, 1, 0), scene);
    // Al seguir al jugador se traslada la órbita completa, conservando el zoom y la orientación.
    this.camera.overrideCloneAlphaBetaRadius = true;
    this.camera.lowerRadiusLimit = 3;
    this.camera.upperRadiusLimit = 40;
    this.camera.lowerBetaLimit = 0.15;
    this.camera.upperBetaLimit = Math.PI / 2 - 0.02;
    this.camera.wheelDeltaPercentage = 0.01;
    this.camera.minZ = 0.1;
    // Las flechas mueven al personaje, no la cámara.
    this.camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");
    if (canvas) this.camera.attachControl(canvas, true);
    scene.activeCamera = this.camera;
  }

  /**
   * Ajustes de control de la cámara elegidos por el jugador.
   * `sensitivity` multiplica la velocidad de giro con el ratón (1 = la de serie); `invertY` invierte el eje vertical.
   */
  setControls({ sensitivity, invertY }: CameraControls): void {
    if (!(sensitivity > 0) || !Number.isFinite(sensitivity))
      throw new RangeError(`Sensibilidad de cámara no válida: ${sensitivity}`);
    const base = BASE_ANGULAR_SENSIBILITY / sensitivity;
    this.camera.angularSensibilityX = base;
    this.camera.angularSensibilityY = invertY ? -base : base;
  }

  /** Orientación horizontal de la vista (0 = mirando hacia +Z). */
  get yaw(): number {
    return Math.atan2(-Math.cos(this.camera.alpha), -Math.sin(this.camera.alpha));
  }

  update(world: World, dt: number): void {
    if (this.target === null) {
      if (this.freeFly) this.#fly(world, dt);
      return;
    }
    const t = world.get(this.target, Transform);
    if (!t) return;
    const goal = new Vector3(t.position[0], t.position[1] + this.targetOffset, t.position[2]);
    if (!this.#smoothed) this.#smoothed = goal.clone();
    const k = 1 - Math.exp(-dt * 14);
    this.#smoothed = Vector3.Lerp(this.#smoothed, goal, k);
    this.camera.setTarget(this.#smoothed);
  }

  #fly(world: World, dt: number): void {
    const input = world.getResource(PlayerInputs)?.get(LOCAL_PLAYER);
    if (!input || (input.move.x === 0 && input.move.y === 0)) return;
    const [dx, dz] = moveDirection(input.move, this.yaw);
    const speed = (input.sprint ? 30 : 10) * Math.max(1, this.camera.radius / 15);
    const t = this.camera.target.clone();
    t.x += dx * speed * dt;
    t.z += dz * speed * dt;
    this.camera.setTarget(t);
    this.#smoothed = null;
  }

  /** Centra la cámara en un punto (p. ej. el objeto seleccionado). */
  focus(point: Vector3): void {
    this.camera.setTarget(point.clone());
    this.#smoothed = null;
  }

  dispose(): void {
    this.camera.dispose();
  }
}
