import {
  CORE,
  component,
  definePlugin,
  defineSystem,
  z,
  type CharacterControllerData,
  type PhysicsBodyData,
  type RenderableData,
  type TransformData,
} from "@universe/plugin-sdk";
import { halfHeightOf, isOnPad, padArea } from "./pads.js";

export const JUMP_PAD = "jump-pads:JumpPad";

const JumpPad = component(
  z.object({
    force: z
      .number()
      .min(1)
      .max(40)
      .default(10)
      .meta({ title: "Force (m/s)", description: "Upward launch speed" }),
    cooldown: z
      .number()
      .min(0)
      .max(10)
      .default(0.5)
      .meta({ title: "Cooldown (s)", description: "Seconds before launching the same object again" }),
  }),
);
type JumpPadData = z.infer<typeof JumpPad.schema>;

/** Last launch per pad-object pair, to avoid launching twice in a row. */
const lastLaunch = new Map<string, number>();

const launch = defineSystem({
  name: "launch",
  queries: {
    pads: [JUMP_PAD, CORE.Transform, CORE.Renderable],
    characters: [CORE.CharacterController, CORE.Transform],
    bodies: [CORE.PhysicsBody, CORE.Transform, CORE.Renderable],
  },
  onTick(ctx, { pads, characters, bodies }) {
    if (lastLaunch.size > 2000) lastLaunch.clear();
    for (const pad of pads) {
      const cfg = pad.get<JumpPadData>(JUMP_PAD)!;
      const area = padArea(
        pad.get<TransformData>(CORE.Transform)!,
        pad.get<RenderableData>(CORE.Renderable)!,
      );
      const tryLaunch = (id: number, onPad: boolean) => {
        if (!onPad) return;
        const key = `${pad.id}:${id}`;
        if (ctx.time - (lastLaunch.get(key) ?? -Infinity) < cfg.cooldown) return;
        lastLaunch.set(key, ctx.time);
        ctx.physics.addVelocity(id, [0, cfg.force, 0]);
      };

      for (const c of characters) {
        const t = c.get<TransformData>(CORE.Transform)!;
        const cc = c.get<CharacterControllerData>(CORE.CharacterController)!;
        const feet: [number, number, number] = [t.position[0], t.position[1] - cc.height / 2, t.position[2]];
        tryLaunch(c.id, isOnPad(area, feet, cc.radius * 0.5));
      }
      for (const b of bodies) {
        if (b.id === pad.id || b.get<PhysicsBodyData>(CORE.PhysicsBody)!.motion !== "dynamic") continue;
        const t = b.get<TransformData>(CORE.Transform)!;
        const base = t.position[1] - halfHeightOf(b.get<RenderableData>(CORE.Renderable)!, t.scale[1]);
        tryLaunch(b.id, isOnPad(area, [t.position[0], base, t.position[2]]));
      }
    }
  },
});

export default definePlugin({
  components: { JumpPad },
  prefabs: {
    pad: {
      label: "Jump pad",
      description: "Launches anyone who steps on it upward.",
      components: {
        [CORE.Transform]: { position: [0, 0.1, 0] },
        [CORE.Renderable]: {
          shape: { kind: "cylinder", height: 0.2, diameter: 1.8 },
          material: { color: "#2fe0b0" },
        },
        [CORE.PhysicsBody]: { motion: "static", shape: "cylinder", mass: 0 },
        [JUMP_PAD]: { force: 10, cooldown: 0.5 },
      },
    },
  },
  systems: [launch],
});
