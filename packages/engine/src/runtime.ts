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
  /** Documento de mundo (se valida). */
  world: unknown;
  /** Canvas para los controles de cámara (cliente). */
  canvas?: HTMLCanvasElement;
  /** Fuente de entrada local (teclado). Sin ella, la entrada se escribe en `PlayerInputs` desde fuera. */
  input?: InputSource;
  assets?: AssetLoaderOptions;
  registry?: ComponentRegistry;
  fixedDt?: number;
  shadows?: ShadowQuality;
  atmosphere?: boolean;
}

/**
 * Une ECS, render, física, cámara y entrada para ejecutar un mundo.
 * El mismo runtime funciona en el navegador y en Node (con `createHeadlessRenderer`).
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

  /** Crea el personaje de un jugador en el punto de aparición. No se guarda con el mundo. */
  spawnPlayer(playerId = LOCAL_PLAYER): Entity {
    const w = this.world;
    const e = w.create({ transient: true });
    const cfg = w.add(e, CharacterController, {});
    w.add(e, Name, { value: playerId === LOCAL_PLAYER ? "Jugador" : playerId });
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
   * `play`: simulación en marcha y cámara siguiendo al jugador.
   * `edit`: simulación en pausa y cámara libre (WASD desplaza la vista).
   */
  setMode(mode: RuntimeMode): void {
    this.#mode = mode;
    this.scheduler.paused = mode === "edit";
    this.camera.freeFly = mode === "edit";
    this.camera.target = mode === "play" ? this.#localPlayer : null;
  }

  /**
   * Suma un cambio de velocidad (m/s) a un personaje o a un cuerpo dinámico, independiente de la masa.
   * Devuelve `false` si la entidad no es ninguna de las dos cosas.
   */
  addVelocity(entity: Entity, deltaV: Vec3): boolean {
    return (
      this.#characters.addVelocity(this.world, entity, deltaV) || this.physics.addVelocity(entity, deltaV)
    );
  }

  /** Aplica un impulso (N·s) a un cuerpo dinámico. Los personajes no tienen masa: usa `addVelocity`. */
  applyImpulse(entity: Entity, impulse: Vec3): boolean {
    return this.physics.applyImpulse(entity, impulse);
  }

  get localPlayer(): Entity | null {
    return this.#localPlayer;
  }

  /** Avanza `ticks` ticks fijos sin bucle de render (tests, servidor). */
  step(ticks = 1, options: { render?: boolean } = {}): void {
    for (let i = 0; i < ticks; i++) {
      this.scheduler.frame(this.scheduler.fixedDt);
      if (options.render) this.#renderer.scene.render();
    }
  }

  /** Arranca el bucle de render del navegador. */
  start(): void {
    if (this.#running) return;
    this.#running = true;
    const { engine, scene } = this.#renderer;
    // El tiempo se mide aquí y no con engine.getDeltaTime(): NullEngine no lo calcula (siempre 0).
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

  /** Documento del estado actual del mundo (sin jugadores). */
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
