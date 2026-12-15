import { PhysicsBody, Renderable, Transform } from "../components/core.js";
import type { Entity } from "../ecs/component.js";
import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";
import { applyTransform, readTransform, type RenderBridge } from "../babylon/render-bridge.js";
import type { PhysicsPort } from "../physics/port.js";

/**
 * Crea los cuerpos físicos cuando su malla está lista, avanza la simulación y devuelve
 * la posición de los cuerpos dinámicos al componente `Transform` (la física manda sobre ellos).
 */
export class PhysicsSystem implements System {
  readonly name = "core:physics";
  readonly phase = "fixed" as const;
  readonly order = SystemOrder.physics;
  readonly #unsubscribe: (() => void)[];

  constructor(
    private readonly physics: PhysicsPort,
    private readonly bridge: RenderBridge,
    world: World,
  ) {
    const drop = (e: Entity) => physics.removeBody(e);
    // Reemplazar Transform o PhysicsBody (editor, carga) reconstruye el cuerpo en el siguiente tick.
    this.#unsubscribe = [
      world.onRemoved(PhysicsBody, drop),
      world.onRemoved(Renderable, drop),
      world.onAdded(Transform, drop),
      world.onAdded(PhysicsBody, drop),
    ];
  }

  update(world: World, dt: number): void {
    for (const entity of world.query(PhysicsBody, Renderable, Transform)) {
      if (this.physics.hasBody(entity) || !this.bridge.isReady(entity)) continue;
      const node = this.bridge.getNode(entity);
      if (!node) continue;
      applyTransform(node, world.require(entity, Transform));
      node.computeWorldMatrix(true);
      this.physics.addBody(entity, node, world.require(entity, PhysicsBody));
    }

    this.physics.step(dt);

    for (const entity of world.query(PhysicsBody, Transform)) {
      if (world.require(entity, PhysicsBody).motion !== "dynamic") continue;
      const node = this.bridge.getNode(entity);
      if (node) readTransform(node, world.require(entity, Transform));
    }
  }

  dispose(): void {
    this.#unsubscribe.forEach((fn) => fn());
  }
}
