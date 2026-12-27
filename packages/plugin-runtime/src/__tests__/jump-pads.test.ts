import { Transform, type Runtime } from "@universe/engine";
import { afterEach, describe, expect, it } from "vitest";
import type { PluginHost } from "../host.js";
import { bootRuntime, entity, jumpPadsSource, nodeHost, run, testWorld } from "./helpers.js";

const open: { host: PluginHost; runtime: Runtime }[] = [];
afterEach(() => {
  for (const { host, runtime } of open.splice(0)) {
    host.dispose();
    runtime.dispose();
  }
});

const pad = entity(10, {
  "core:Name": { value: "Pad" },
  "core:Transform": { position: [0, 0.1, 0] },
  "core:Renderable": { shape: { kind: "cylinder", height: 0.2, diameter: 1.8 } },
  "core:PhysicsBody": { motion: "static", shape: "cylinder", mass: 0 },
  "jump-pads:JumpPad": { force: 10, cooldown: 0.5 },
});

async function boot(withPlugin: boolean) {
  const host = await nodeHost();
  await host.load(withPlugin ? [jumpPadsSource()] : []);
  const runtime = await bootRuntime(host, testWorld([pad], { "jump-pads": "1.0.0" }));
  open.push({ host, runtime });
  return { host, runtime };
}

describe("jump-pads plugin (worker + headless engine)", () => {
  it("launches the player who steps on the pad, with no specific code in the engine", async () => {
    const { host, runtime } = await boot(true);
    expect(host.plugin("jump-pads")?.status).toBe("active");
    expect(runtime.loadReport.orphaned).toEqual([]);
    const player = runtime.spawnPlayer();
    let peak = 0;
    await run(runtime, host, 180, () => {
      peak = Math.max(peak, runtime.world.require(player, Transform).position[1]);
    });
    // 10 m/s upward → ~5 m high; a normal jump does not exceed ~2.5 m.
    expect(peak).toBeGreaterThan(4);
    const info = host.plugin("jump-pads")!;
    expect(info.stats.rejected).toBe(0);
    expect(info.stats.ticks).toBeGreaterThan(150);
  });

  it("offers its prefab and describes its component for the editor", async () => {
    const { host } = await boot(true);
    expect(host.prefabs.map((p) => p.label)).toEqual(["Jump pad"]);
    const schema = host.describeComponent("jump-pads:JumpPad")?.schema;
    expect(schema?.type).toBe("object");
    expect(schema?.type === "object" && Object.keys(schema.properties)).toEqual(["force", "cooldown"]);
    expect(schema?.type === "object" && schema.properties.force?.title).toBe("Force (m/s)");
  });

  it("without the plugin, the pad is kept as orphan data and does not launch", async () => {
    const { host, runtime } = await boot(false);
    expect(runtime.loadReport.orphaned.map((o) => o.component)).toEqual(["jump-pads:JumpPad"]);
    const player = runtime.spawnPlayer();
    let peak = 0;
    await run(runtime, host, 120, () => {
      peak = Math.max(peak, runtime.world.require(player, Transform).position[1]);
    });
    expect(peak).toBeLessThan(1.5);
    expect(runtime.save().entities.find((e) => e.id === 10)?.components["jump-pads:JumpPad"]).toBeDefined();
  });
});
