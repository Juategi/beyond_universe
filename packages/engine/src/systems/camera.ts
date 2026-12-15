import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { Scene } from "@babylonjs/core/scene.js";
import { Transform } from "../components/core.js";
import type { Entity } from "../ecs/component.js";
import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";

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
  #smoothed: Vector3 | null = null;

  constructor(scene: Scene, canvas?: HTMLCanvasElement) {
    this.camera = new ArcRotateCamera("camera", -Math.PI / 2, 1.15, 9, new Vector3(0, 1, 0), scene);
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

  /** Orientación horizontal de la vista (0 = mirando hacia +Z). */
  get yaw(): number {
    return Math.atan2(-Math.cos(this.camera.alpha), -Math.sin(this.camera.alpha));
  }

  update(world: World, dt: number): void {
    if (this.target === null) return;
    const t = world.get(this.target, Transform);
    if (!t) return;
    const goal = new Vector3(t.position[0], t.position[1] + 0.6, t.position[2]);
    if (!this.#smoothed) this.#smoothed = goal.clone();
    const k = 1 - Math.exp(-dt * 14);
    this.#smoothed = Vector3.Lerp(this.#smoothed, goal, k);
    this.camera.setTarget(this.#smoothed);
  }

  dispose(): void {
    this.camera.dispose();
  }
}
