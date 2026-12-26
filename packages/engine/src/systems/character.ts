import {
  CharacterController,
  PlayerControlled,
  SpawnPoint,
  Transform,
  type Vec3,
} from "../components/core.js";
import type { Entity } from "../ecs/component.js";
import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";
import { emptyInput, PlayerInputs } from "../input/actions.js";
import type { PhysicsPort } from "../physics/port.js";
import type { WorldSettings } from "../world-format/document.js";

/** Cuaternión de una rotación alrededor de Y. */
export function yawToQuat(yaw: number): [number, number, number, number] {
  return [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
}

/** Dirección en el plano XZ para una entrada de movimiento y una orientación de vista. */
export function moveDirection(move: { x: number; y: number }, yaw: number): [number, number] {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  // Babylon es levógiro con Y arriba: mirando a +Z, la derecha es +X.
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  return [fx * move.y + rx * move.x, fz * move.y + rz * move.x];
}

/** Mueve personajes a partir de la entrada de su jugador, con colisiones resueltas por la física. */
export class CharacterSystem implements System {
  readonly name = "core:character";
  readonly phase = "fixed" as const;
  readonly order = SystemOrder.gameplay;
  readonly #unsubscribe: (() => void)[];
  /** Cambios de velocidad externos (plataformas de salto, explosiones…) pendientes de aplicar. */
  readonly #pending = new Map<Entity, Vec3>();
  /** Personajes lanzados hacia arriba: siguen en el aire mientras suban, aunque el suelo aún esté cerca. */
  readonly #launched = new Set<Entity>();

  constructor(
    private readonly physics: PhysicsPort,
    private readonly settings: WorldSettings,
    world: World,
  ) {
    this.#unsubscribe = [
      world.onRemoved(CharacterController, (e) => {
        physics.removeCharacter(e);
        this.#pending.delete(e);
        this.#launched.delete(e);
      }),
      world.onAdded(Transform, (e, t) => physics.getCharacter(e)?.setPosition(t.position)),
    ];
  }

  /**
   * Suma un cambio de velocidad (m/s) a un personaje en el siguiente tick. Se aplica después de la
   * entrada del jugador, así que un impulso hacia arriba despega al personaje aunque esté apoyado.
   */
  addVelocity(world: World, entity: Entity, deltaV: Vec3): boolean {
    if (!world.has(entity, CharacterController)) return false;
    const prev = this.#pending.get(entity) ?? [0, 0, 0];
    this.#pending.set(entity, [prev[0] + deltaV[0], prev[1] + deltaV[1], prev[2] + deltaV[2]]);
    return true;
  }

  update(world: World, dt: number): void {
    const inputs = world.getResource(PlayerInputs);
    const gravity = this.settings.gravity;

    for (const entity of world.query(CharacterController, Transform)) {
      const cfg = world.require(entity, CharacterController);
      const transform = world.require(entity, Transform);
      const character =
        this.physics.getCharacter(entity) ??
        this.physics.createCharacter(entity, transform.position, { height: cfg.height, radius: cfg.radius });

      const playerId = world.get(entity, PlayerControlled)?.playerId;
      const input = (playerId && inputs?.get(playerId)) || emptyInput();

      const [dx, dz] = moveDirection(input.move, input.yaw);
      const speed = input.sprint ? cfg.runSpeed : cfg.walkSpeed;
      const desired: Vec3 = [dx * speed, 0, dz * speed];

      const support = character.checkSupport(dt);
      const current = character.getVelocity();
      if (this.#launched.has(entity) && current[1] <= 0) this.#launched.delete(entity);
      let velocity: Vec3;
      if (support.supported && !this.#launched.has(entity)) {
        // Havok puede seguir detectando apoyo durante los primeros centímetros del despegue.
        if (input.jump && cfg.jumpSpeed > 0) this.#launched.add(entity);
        velocity = [desired[0], input.jump ? cfg.jumpSpeed : 0, desired[2]];
      } else {
        const k = cfg.airControl;
        velocity = [
          current[0] + (desired[0] - current[0]) * k * dt * 10,
          current[1] + gravity[1] * dt,
          current[2] + (desired[2] - current[2]) * k * dt * 10,
        ];
      }
      const extra = this.#pending.get(entity);
      if (extra) {
        velocity = [velocity[0] + extra[0], velocity[1] + extra[1], velocity[2] + extra[2]];
        this.#pending.delete(entity);
        if (extra[1] > 0) this.#launched.add(entity);
      }
      character.setVelocity(velocity);
      character.integrate(dt, support, gravity);

      transform.position = character.getPosition();
      if (Math.hypot(dx, dz) > 0.01) transform.rotation = yawToQuat(Math.atan2(dx, dz));

      if (transform.position[1] < this.settings.killZ) this.#respawn(world, entity);
    }
  }

  #respawn(world: World, entity: Entity): void {
    const spawn = findSpawn(world);
    const character = this.physics.getCharacter(entity);
    if (!character) return;
    character.setPosition(spawn);
    character.setVelocity([0, 0, 0]);
    this.#launched.delete(entity);
    world.require(entity, Transform).position = spawn;
  }

  dispose(): void {
    this.#unsubscribe.forEach((fn) => fn());
  }
}

/** Posición del primer punto de aparición con la etiqueta pedida (o el origen elevado si no hay). */
export function findSpawn(world: World, tag = "default"): Vec3 {
  for (const e of world.query(SpawnPoint, Transform)) {
    if (world.require(e, SpawnPoint).tag === tag) return [...world.require(e, Transform).position];
  }
  return [0, 2, 0];
}
