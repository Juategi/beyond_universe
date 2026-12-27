import type { InstantiatedEntries } from "@babylonjs/core/assetContainer.js";
import type { Animation } from "@babylonjs/core/Animations/animation.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";

export interface LocomotionPose {
  /** Normalized phases. The stride phase represents a two-step cycle. */
  idlePhase: number;
  stride: number;
  jumpPhase: number;
  runningJump: boolean;
  /** Blend weights in [0,1]. */
  moving: number;
  running: number;
  jumping: number;
}

const clips = ["idle", "walk", "run", "jump", "runningjump"] as const;
type Clip = (typeof clips)[number];
type Channel = {
  node: TransformNode;
  property: "position" | "rotationQuaternion";
  rest: Vector3 | Quaternion;
  curves: Partial<Record<Clip, Animation>>;
};

/** Blends the skeleton tracks per joint. A missing track keeps the bind pose. */
export class LocomotionAnimator {
  readonly #channels = new Map<string, Channel>();
  readonly #duration = new Map<Clip, number>();
  readonly #root: TransformNode;
  constructor(model: InstantiatedEntries, scale: number) {
    const root = model.rootNodes[0];
    if (!(root instanceof TransformNode) || !model.skeletons.length)
      throw new Error("The character skeleton is missing.");
    this.#root = root;
    root.scaling.scaleInPlace(scale);
    for (const clip of clips) {
      const group = model.animationGroups.find((g) => g.name.split("/").at(-1) === clip);
      if (!group) throw new Error("Missing animation " + clip);
      group.stop();
      this.#duration.set(clip, group.to);
      for (const { target, animation } of group.targetedAnimations) {
        const property = animation.targetProperty;
        if (
          !(target instanceof TransformNode) ||
          (property !== "position" && property !== "rotationQuaternion")
        )
          continue;
        const key = target.uniqueId + ":" + property;
        const channel: Channel = this.#channels.get(key) ?? {
          node: target,
          property,
          rest: target[property]!.clone(),
          curves: {},
        };
        channel.curves[clip] = animation;
        this.#channels.set(key, channel);
      }
    }
  }

  apply(pose: LocomotionPose, feetOffset: number) {
    this.#root.position.y = feetOffset;
    // When running, takeoff spans frames 4–7 and the flight ends at frame 24 of 30.
    const phase = pose.jumpPhase;
    const runFrame =
      phase < 0.24
        ? 4 + (3 * phase) / 0.24
        : phase < 0.68
          ? 7 + (17 * (phase - 0.24)) / 0.44
          : 24 + (6 * (phase - 0.68)) / 0.32;
    const frame = {
      runningjump: (runFrame / 30) * this.#duration.get("runningjump")!,
      idle: pose.idlePhase * this.#duration.get("idle")!,
      walk: pose.stride * this.#duration.get("walk")!,
      // Aligns the same foot's contact in both cycles.
      run: ((pose.stride + 0.38) % 1) * this.#duration.get("run")!,
      jump: pose.jumpPhase * this.#duration.get("jump")!,
    };
    for (const { node, property, rest, curves } of this.#channels.values()) {
      const sample = (clip: Clip): Vector3 | Quaternion => curves[clip]?.evaluate(frame[clip]) ?? rest;
      const out = node[property]!;
      const blend = (clip: Clip, weight: number) => {
        if (weight <= 0) return;
        const value = sample(clip);
        if (out instanceof Quaternion && value instanceof Quaternion)
          Quaternion.SlerpToRef(out, value, weight, out);
        if (out instanceof Vector3 && value instanceof Vector3) Vector3.LerpToRef(out, value, weight, out);
      };
      blend("idle", 1);
      blend("walk", pose.moving);
      blend("run", pose.running);
      blend(pose.runningJump ? "runningjump" : "jump", pose.jumping);
    }
  }
}
