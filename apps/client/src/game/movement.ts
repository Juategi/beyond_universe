import {
  CharacterController,
  ENGINE_VERSION,
  LOCAL_PLAYER,
  LocomotionAnimator,
  PlayerInputs,
  Renderable,
  SystemOrder,
  Transform,
  createRuntime,
  moveDirection,
  yawToQuat,
  type InputSource,
  type RuntimeOptions,
  type LocomotionPose,
  type WorldDocumentInput,
} from "@universe/engine";

export const emptyStage = {
  format: "universe.world",
  formatVersion: 1,
  id: "movement",
  name: "Movimiento",
  engine: ENGINE_VERSION,
  entities: [
    {
      id: 1,
      components: {
        "core:Transform": { v: 1, data: { position: [0, -0.5, 0] } },
        "core:Renderable": {
          v: 1,
          data: {
            shape: { kind: "box", size: [2048, 1, 2048] },
            material: { style: "grid", color: "#537b8c" },
          },
        },
        "core:PhysicsBody": { v: 1, data: { motion: "static", shape: "box", mass: 0 } },
      },
    },
    {
      id: 2,
      components: {
        "core:Transform": { v: 1, data: { position: [0, 0.93, 0] } },
        "core:SpawnPoint": { v: 1, data: {} },
      },
    },
  ],
} satisfies WorldDocumentInput;

const walk = 1.55,
  run = 4.1,
  jumpSpeed = 3.15;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const approach = (a: number, b: number, step: number) => a + Math.max(-step, Math.min(step, b - a));

/** Control de marcha a paso fijo. Los clips se sincronizan con los metros recorridos. */
export class Movement {
  readonly pose: LocomotionPose = {
    idlePhase: 0,
    stride: 0,
    jumpPhase: 0,
    runningJump: false,
    moving: 0,
    running: 0,
    jumping: 0,
  };
  speed = 0;
  yaw = 0;
  #jumpHeld = false;
  #jumpTime = 0;
  state: "idle" | "walk" | "run" | "takeoff" | "air" | "land" = "idle";

  step(actions: ReturnType<InputSource["read"]>, cameraYaw: number, dt: number) {
    const [x, z] = moveDirection(actions.move, cameraYaw);
    const strength = Math.min(1, Math.hypot(x, z));
    const turn = Math.atan2(x, z) - this.yaw;
    const delta = strength > 0 ? Math.atan2(Math.sin(turn), Math.cos(turn)) : 0;
    const target = strength * (actions.sprint ? run : walk) * Math.max(0, Math.cos(delta));
    this.speed = approach(this.speed, target, dt * (target > this.speed ? 10 : 14));
    this.yaw = approach(this.yaw, this.yaw + delta, dt * 14);
    const pose = this.pose;
    pose.idlePhase = (pose.idlePhase + dt / 4.167) % 1;
    pose.moving = clamp(this.speed / walk);
    pose.running = clamp((this.speed - walk) / (run - walk));
    pose.stride = (pose.stride + (dt * this.speed) / (1.65 + 1.6 * pose.running)) % 1;

    if (actions.jump && !this.#jumpHeld && !this.airborne) {
      pose.runningJump = this.speed > 2.5;
      this.state = "takeoff";
      this.#jumpTime = 0;
    }
    this.#jumpHeld = actions.jump;
    this.#jumpTime += dt;
    let jump = false;
    if (this.state === "takeoff") {
      const t = clamp(this.#jumpTime / 0.13);
      pose.jumping = clamp(t * 2);
      pose.jumpPhase = 0.24 * t;
      if (t === 1) {
        this.state = "air";
        this.#jumpTime = 0;
        jump = true;
      }
    } else if (this.state === "air") {
      pose.jumpPhase = 0.24 + 0.44 * clamp(this.#jumpTime / ((2 * jumpSpeed) / 9.81));
    } else if (this.state === "land") {
      const t = clamp(this.#jumpTime / 0.18);
      pose.jumpPhase = 0.68 + 0.32 * t;
      pose.jumping = 1 - t;
      if (t === 1) this.state = "idle";
    }
    if (!this.airborne) this.state = this.speed < 0.01 ? "idle" : pose.running > 0.5 ? "run" : "walk";
    const sprint = this.speed > walk;
    return { move: { x: 0, y: this.speed / (sprint ? run : walk) }, yaw: this.yaw, sprint, jump };
  }
  get airborne() {
    return this.state === "takeoff" || this.state === "air" || this.state === "land";
  }
  land() {
    if (this.state !== "air" || this.#jumpTime < 0.2) return;
    this.state = "land";
    this.#jumpTime = 0;
  }
}

export async function createMovementStage(
  options: Omit<RuntimeOptions, "world" | "input">,
  input: InputSource,
  asset: string,
) {
  const runtime = createRuntime({
    ...options,
    world: emptyStage,
    assets: { ...options.assets, embedded: new Map([["human.glb", asset]]) },
  });
  try {
    const { world, camera, physics, scheduler } = runtime;
    const player = runtime.spawnPlayer();
    world.add(player, CharacterController, { walkSpeed: walk, runSpeed: run, jumpSpeed, airControl: 0.22 });
    world.add(player, Renderable, { shape: { kind: "model", asset: "human.glb" } });
    const model = await runtime.bridge.model(player);
    if (!model) throw new Error("No se pudo cargar el personaje.");
    const animator = new LocomotionAnimator(model, 0.37);
    const motion = new Movement();
    camera.targetOffset = 0.14;
    camera.camera.panningSensibility = 0;
    camera.camera.radius = 4.4;
    camera.camera.lowerRadiusLimit = 2.7;
    camera.camera.upperRadiusLimit = 10;
    camera.camera.lowerBetaLimit = 0.55;
    const transform = world.require(player, Transform);
    const inputs = world.getResource(PlayerInputs)!;
    scheduler.add({
      name: "movement:input",
      phase: "fixed",
      order: SystemOrder.gameplay - 1,
      update(_world, dt) {
        inputs.set(LOCAL_PLAYER, motion.step(input.read(), camera.yaw, dt));
      },
    });
    let ground = transform.position[1];
    scheduler.add({
      name: "movement:pose",
      phase: "fixed",
      order: SystemOrder.postPhysics,
      update() {
        const body = physics.getCharacter(player)!;
        const [x, y, z] = transform.position;
        transform.rotation = yawToQuat(motion.yaw);
        if (Math.abs(body.getVelocity()[1]) < 0.001 && y < 1.04) {
          ground = y;
          motion.land();
        }
        // El pavimento se repite cada cuatro metros. Mantener el origen cerca evita llegar al borde.
        if (Math.abs(x) > 512 || Math.abs(z) > 512) {
          transform.position = [x - Math.round(x / 128) * 128, y, z - Math.round(z / 128) * 128];
          body.setPosition(transform.position);
          camera.focus(
            camera.camera.target.set(transform.position[0], y + camera.targetOffset, transform.position[2]),
          );
        }
        animator.apply(motion.pose, motion.state === "air" ? -ground : -y);
      },
    });
    animator.apply(motion.pose, -ground);
    return { runtime, motion };
  } catch (error) {
    runtime.dispose();
    throw error;
  }
}
