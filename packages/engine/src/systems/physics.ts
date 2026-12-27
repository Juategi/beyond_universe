import { PhysicsBody, Renderable, Transform } from "../components/core.js";
import type { Entity } from "../ecs/component.js";
import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";
import { applyTransform, readTransform, type RenderBridge } from "../babylon/render-bridge.js";
import type { PhysicsPort } from "../physics/port.js";

/**
 * Creates physics bodies when their mesh is ready, advances the simulation and writes
 * the position of dynamic bodies back to the `Transform` component (physics is authoritative over them).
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
    // Replacing Transform or PhysicsBody (editor, loading) rebuilds the body on the next tick.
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
