import { SystemOrder, type System } from "../ecs/scheduler.js";
import type { World } from "../ecs/world.js";
import { LOCAL_PLAYER, PlayerInputs, type PlayerInput } from "../input/actions.js";

export interface InputSource {
  read(): Omit<PlayerInput, "yaw">;
}

/** Copies the local input (keyboard + camera orientation) to the `PlayerInputs` resource every frame. */
export class LocalInputSystem implements System {
  readonly name = "core:local-input";
  readonly phase = "pre" as const;
  readonly order = SystemOrder.input;

  constructor(
    private readonly source: InputSource,
    private readonly yaw: () => number,
    private readonly playerId = LOCAL_PLAYER,
  ) {}

  update(world: World): void {
    let inputs = world.getResource(PlayerInputs);
    if (!inputs) world.setResource(PlayerInputs, (inputs = new Map()));
    inputs.set(this.playerId, { ...this.source.read(), yaw: this.yaw() });
  }
}
