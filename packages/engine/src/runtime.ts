import { setupEnvironment, type ShadowQuality } from "./babylon/environment.js";
import { AssetLoader, type AssetLoaderOptions } from "./babylon/assets.js";
import { RenderBridge } from "./babylon/render-bridge.js";
import {
  CharacterController,
  createCoreRegistry,
  Name,
  PlayerControlled,
  Renderable,
  Transform,
  type Vec3,
} from "./components/core.js";
import type { ComponentRegistry, Entity } from "./ecs/component.js";
import { Scheduler } from "./ecs/scheduler.js";
import { World } from "./ecs/world.js";
import { LOCAL_PLAYER, PlayerInputs } from "./input/actions.js";
import { HavokPhysics, type HavokModule } from "./physics/havok.js";
import type { PhysicsPort } from "./physics/port.js";
import type { Renderer } from "./renderer.js";
import { FollowCamera } from "./systems/camera.js";
import { CharacterSystem, findSpawn } from "./systems/character.js";
import { LocalInputSystem, type InputSource } from "./systems/local-input.js";
import { PhysicsSystem } from "./systems/physics.js";
import {
  loadWorldDocument,
  parseWorldDocument,
  serializeWorld,
  type LoadReport,
  type WorldDocument,
  type WorldMeta,
} from "./world-format/document.js";

export type RuntimeMode = "play" | "edit";

export interface RuntimeOptions {
  renderer: Renderer;
  havok: HavokModule;
  /** World document (it is validated). */
  world: unknown;
  /** Canvas for the camera controls (client). */
  canvas?: HTMLCanvasElement;
  /** Local input source (keyboard). Without it, input is written to `PlayerInputs` from outside. */
  input?: InputSource;
  assets?: AssetLoaderOptions;
  registry?: ComponentRegistry;
  fixedDt?: number;
  shadows?: ShadowQuality;
  atmosphere?: boolean;
}

/**
 * Ties together ECS, rendering, physics, camera and input to run a world.
 * The same runtime works in the browser and in Node (with `createHeadlessRenderer`).
 */
export class Runtime {
  readonly world: World;
  readonly scheduler: Scheduler;
  readonly physics: PhysicsPort;
  readonly bridge: RenderBridge;
  readonly camera: FollowCamera;
  readonly loadReport: LoadReport;
  readonly meta: WorldMeta;
  readonly #renderer: Renderer;
  readonly #assets: AssetLoader;
  readonly #environment: ReturnType<typeof setupEnvironment>;
  #running = false;
  #mode: RuntimeMode = "play";
  #localPlayer: Entity | null = null;
  readonly #characters: CharacterSystem;

  constructor(options: RuntimeOptions) {
    const doc = parseWorldDocument(options.world);
    const { entities: _entities, format: _format, formatVersion: _fv, ...meta } = doc;
    this.meta = meta;
    this.#renderer = options.renderer;
    const scene = options.renderer.scene;

    this.world = new World(options.registry ?? createCoreRegistry());
    this.world.setResource(PlayerInputs, new Map());
    this.scheduler = new Scheduler(this.world, options.fixedDt ? { fixedDt: options.fixedDt } : {});

    this.#environment = setupEnvironment(
      options.renderer,
      doc.settings,
      options.shadows ?? "high",
      options.atmosphere ?? true,
    );
    this.physics = new HavokPhysics(scene, options.havok, doc.settings.gravity);
    this.#assets = new AssetLoader(scene, options.assets);
    this.bridge = new RenderBridge(
      this.world,
      scene,
      this.#assets,
      this.#environment.shadows,
      options.renderer.backend !== "null",
    );
    this.camera = new FollowCamera(scene, options.canvas);

    this.loadReport = loadWorldDocument(doc, this.world);

    if (options.input) this.scheduler.add(new LocalInputSystem(options.input, () => this.camera.yaw));
    this.#characters = new CharacterSystem(this.physics, doc.settings, this.world);
    this.scheduler
      .add(this.#characters)
      .add(new PhysicsSystem(this.physics, this.bridge, this.world))
      .add(this.camera)
      .add(this.bridge);
  }

  /** Creates a player's character at the spawn point. It is not saved with the world. */
  spawnPlayer(playerId = LOCAL_PLAYER): Entity {
    const w = this.world;
    const e = w.create({ transient: true });
    const cfg = w.add(e, CharacterController, {});
    w.add(e, Name, { value: playerId === LOCAL_PLAYER ? "Player" : playerId });
    w.add(e, Transform, { position: findSpawn(w) });
    w.add(e, Renderable, {
      shape: { kind: "capsule", height: cfg.height, radius: cfg.radius },
      material: { color: "#e6ebf5" },
    });
    w.add(e, PlayerControlled, { playerId });
    if (playerId === LOCAL_PLAYER) {
      this.#localPlayer = e;
      if (this.#mode === "play") this.camera.target = e;
    }
    return e;
  }

  get mode(): RuntimeMode {
    return this.#mode;
  }

  /**
   * `play`: simulation running and camera following the player.
   * `edit`: simulation paused and free camera (WASD moves the view).
   */
  setMode(mode: RuntimeMode): void {
    this.#mode = mode;
    this.scheduler.paused = mode === "edit";
    this.camera.freeFly = mode === "edit";
    this.camera.target = mode === "play" ? this.#localPlayer : null;
  }

  /**
   * Adds a velocity change (m/s) to a character or a dynamic body, independent of mass.
   * Returns `false` if the entity is neither.
   */
  addVelocity(entity: Entity, deltaV: Vec3): boolean {
    return (
      this.#characters.addVelocity(this.world, entity, deltaV) || this.physics.addVelocity(entity, deltaV)
    );
  }

  /** Applies an impulse (N·s) to a dynamic body. Characters have no mass: use `addVelocity`. */
  applyImpulse(entity: Entity, impulse: Vec3): boolean {
    return this.physics.applyImpulse(entity, impulse);
  }

  get localPlayer(): Entity | null {
    return this.#localPlayer;
  }

  /** Advances `ticks` fixed ticks without a render loop (tests, server). */
  step(ticks = 1, options: { render?: boolean } = {}): void {
    for (let i = 0; i < ticks; i++) {
      this.scheduler.frame(this.scheduler.fixedDt);
      if (options.render) this.#renderer.scene.render();
    }
  }

  /** Starts the browser render loop. */
  start(): void {
    if (this.#running) return;
    this.#running = true;
    const { engine, scene } = this.#renderer;
    // Time is measured here rather than with engine.getDeltaTime(): NullEngine does not compute it (always 0).
    let last = performance.now();
    engine.runRenderLoop(() => {
      const now = performance.now();
      this.scheduler.frame((now - last) / 1000);
      last = now;
      scene.render();
    });
  }

  stop(): void {
    this.#running = false;
    this.#renderer.engine.stopRenderLoop();
  }

  get scene() {
    return this.#renderer.scene;
  }

  get fps(): number {
    return this.#renderer.engine.getFps();
  }

  /** Document with the current state of the world (without players). */
  save(): WorldDocument {
    return serializeWorld(this.world, this.meta);
  }

  dispose(): void {
    this.stop();
    this.scheduler.dispose();
    this.physics.dispose();
    this.#assets.dispose();
    this.#environment.dispose();
  }
}

export function createRuntime(options: RuntimeOptions): Runtime {
  return new Runtime(options);
}
