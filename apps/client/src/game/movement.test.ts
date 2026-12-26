import { expect, it } from "vitest";
import {
  Transform,
  Renderable,
  createHeadlessRenderer,
  emptyInput,
  type InputSource,
} from "@universe/engine";
import { loadHavokForNode } from "@universe/engine/node";
import human from "../assets/human.glb?inline";
import { Movement, createMovementStage } from "./movement";

it("acelera, gira por el arco corto y frena hasta el reposo", () => {
  const m = new Movement();
  const input = emptyInput();
  input.move.y = 1;
  m.step(input, 0, 1 / 60);
  expect(m.speed).toBeGreaterThan(0);
  expect(m.speed).toBeLessThan(1.55);
  for (let i = 0; i < 60; i++) m.step(input, 0, 1 / 60);
  expect(m.state).toBe("walk");
  expect(m.speed).toBeCloseTo(1.55);
  input.sprint = true;
  for (let i = 0; i < 60; i++) m.step(input, 0, 1 / 60);
  expect(m.state).toBe("run");
  expect(m.speed).toBeCloseTo(4.1);
  m.yaw = Math.PI - 0.1;
  m.step(input, -Math.PI + 0.1, 1 / 60);
  expect(m.yaw).toBeCloseTo(Math.PI + 0.1);
  for (let i = 0; i < 60; i++) m.step(emptyInput(), 0, 1 / 60);
  expect(m.state).toBe("idle");
  expect(m.speed).toBe(0);
});

it("carga únicamente el suelo y el humano, mueve el esqueleto y salta una vez por pulsación con Havok", async () => {
  const renderer = createHeadlessRenderer();
  const actions = emptyInput();
  const input: InputSource = { read: () => actions };
  const { runtime, motion } = await createMovementStage(
    { renderer, havok: await loadHavokForNode() },
    input,
    human,
  );
  try {
    const e = runtime.localPlayer!;
    const t = runtime.world.require(e, Transform);
    expect(runtime.meta.plugins).toEqual({});
    expect(runtime.meta.gameMode).toBe("free");
    expect([...runtime.world.query(Renderable)]).toHaveLength(2);
    expect(runtime.world.require(e, Renderable).shape).toEqual({ kind: "model", asset: "human.glb" });
    const model = (await runtime.bridge.model(e))!;
    expect(model.skeletons.length).toBe(1);
    expect(model.animationGroups.map((g) => g.name.split("/").at(-1)).sort()).toEqual([
      "idle",
      "jump",
      "run",
      "runningjump",
      "walk",
    ]);
    runtime.step(12);
    const leg = runtime.scene.getTransformNodeByName("e" + e + "/UpperLeg.L")!;
    const rest = leg.rotationQuaternion!.clone();
    const y = t.position[1];
    actions.move.y = 1;
    runtime.step(42);
    expect(t.position[2]).toBeGreaterThan(0.85);
    expect(leg.rotationQuaternion!.equalsWithEpsilon(rest, 0.01)).toBe(false);
    actions.move.y = 0;
    runtime.step(16);
    actions.jump = true;
    const states = new Set<string>();
    let maxY = y,
      takeoffs = 0;
    for (let i = 0; i < 150; i++) {
      const before = motion.state;
      runtime.step();
      states.add(motion.state);
      if (motion.state === "takeoff" && before !== "takeoff") takeoffs++;
      maxY = Math.max(maxY, t.position[1]);
    }
    expect([...states]).toEqual(["takeoff", "air", "land", "idle"]);
    expect(takeoffs).toBe(1);
    expect(motion.pose.runningJump).toBe(false);
    expect(maxY - y).toBeGreaterThan(0.4);
    expect(maxY - y).toBeLessThan(0.65);
    expect(Math.abs(t.position[1] - y)).toBeLessThan(0.12);
    actions.jump = false;
    actions.sprint = true;
    actions.move.y = 1;
    runtime.step(36);
    const start = t.position[2];
    actions.jump = true;
    runtime.step(18);
    expect(motion.pose.runningJump).toBe(true);
    expect(motion.state).toBe("air");
    expect(t.position[2] - start).toBeGreaterThan(1.1);
    runtime.step(60);
    expect(motion.state).toBe("run");
    expect(runtime.save().entities).toHaveLength(2);
  } finally {
    runtime.dispose();
    renderer.dispose();
  }
});
