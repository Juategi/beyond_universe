import {
  CharacterController,
  Renderable,
  Transform,
  worldSettingsSchema,
  moveDirection,
  type PlayerInput,
  type Vec3,
  type Runtime,
} from "@universe/engine";
import { type MatchState, uiNodeSchema, checkUiTree, matchResultSchema } from "@universe/plugin-runtime";
import { z } from "zod";

const tree = uiNodeSchema.refine((n) => !checkUiTree(n)).nullable();
const id = z.int().positive();
export const stateSchema = z.object({
  tick: z.int().nonnegative(),
  me: id,
  ack: z.int().nonnegative(),
  player: z.string().max(64),
  online: z.int().min(1).max(1000),
  admin: z.boolean(),
  settings: worldSettingsSchema,
  speeds: CharacterController.schema,
  changes: z.array(z.object({ id, visual: Renderable.schema })).max(10000),
  poses: z.array(Transform.schema.extend({ id })).max(10000),
  ui: z.array(z.object({ pluginId: z.string().max(64), hud: tree, screen: tree })).max(64),
  match: z
    .object({
      mode: z.string().nullable(),
      status: z.enum(["none", "running", "failed", "ended"]),
      result: matchResultSchema.optional(),
      reason: z.string().max(500).optional(),
    })
    .transform((value) => value as MatchState),
});
export type Frame = z.infer<typeof stateSchema>;
type Sample = { seq: number; input: PlayerInput; dt: number };

/** Proyección horizontal limitada. La altura, colisiones y teletransportes los resuelve el servidor. */
export function predict(base: Vec3, samples: Sample[], state: Pick<Frame, "ack" | "speeds">): Vec3 {
  const out: Vec3 = [...base];
  let budget = 0.15;
  for (const { seq, input, dt } of samples) {
    if (seq <= state.ack) continue;
    const [x, z] = moveDirection(input.move, input.yaw);
    const distance = (input.sprint ? state.speeds.runSpeed : state.speeds.walkSpeed) * Math.min(budget, dt);
    out[0] += distance * x;
    out[2] += distance * z;
    budget -= Math.min(budget, dt);
  }
  return out;
}
export function approach(a: Vec3, b: Vec3, alpha: number): Vec3 {
  if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 3) return [...b];
  return [a[0] + (b[0] - a[0]) * alpha, a[1] + (b[1] - a[1]) * alpha, a[2] + (b[2] - a[2]) * alpha];
}

export class Replica {
  readonly entities = new Map<number, number>();
  readonly pending: Sample[] = [];
  private latest: Frame | undefined;
  constructor(private runtime: Runtime) {}
  apply(frame: Frame) {
    const w = this.runtime.world;
    this.latest = frame;
    while (this.pending.length && this.pending[0]!.seq <= frame.ack) this.pending.shift();
    const live = new Set(frame.poses.map((p) => p.id));
    for (const [id, e] of this.entities)
      if (!live.has(id)) {
        w.destroy(e);
        this.entities.delete(id);
      }
    const changes = new Map(frame.changes.map((c) => [c.id, c.visual]));
    for (const pose of frame.poses) {
      let e = this.entities.get(pose.id);
      if (!e) {
        e = w.create({ transient: true });
        this.entities.set(pose.id, e);
        w.add(e, Transform, pose);
      }
      const visual = changes.get(pose.id);
      if (visual) w.add(e, Renderable, visual);
      if (pose.id === frame.me) this.runtime.camera.target = e;
    }
  }
  update(dt: number) {
    const frame = this.latest;
    if (!frame) return;
    for (const pose of frame.poses) {
      const local = pose.id === frame.me;
      const t = this.runtime.world.require(this.entities.get(pose.id)!, Transform);
      const target = local ? predict(pose.position, this.pending, frame) : pose.position;
      t.position = approach(t.position, target, 1 - Math.exp(-dt * (local ? 36 : 20)));
      t.rotation = pose.rotation;
      t.scale = pose.scale;
    }
  }
}
