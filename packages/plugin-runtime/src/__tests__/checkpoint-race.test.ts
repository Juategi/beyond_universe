import { LOCAL_PLAYER, PlayerInputs, Transform, type Runtime, type Vec3 } from "@universe/engine";
import circuit from "@universe/worlds/circuit.world.json" with { type: "json" };
import { afterEach, describe, expect, it } from "vitest";
import type { PluginHost } from "../host.js";
import { bootRuntime, bundledSource, nodeHost, run } from "./helpers.js";

const open: { host: PluginHost; runtime: Runtime }[] = [];
afterEach(() => {
  for (const { host, runtime } of open.splice(0)) {
    host.dispose();
    runtime.dispose();
  }
});

const RINGS = circuit.entities
  .filter((e) => "checkpoint-race:Checkpoint" in e.components)
  .map((e) => (e.components["core:Transform"] as unknown as { data: { position: Vec3 } }).data.position);

async function boot(rules: Record<string, unknown> = circuit.rules) {
  const host = await nodeHost({ gameMode: { id: "checkpoint-race", rules } });
  await host.load([
    bundledSource("@universe/plugin-jump-pads"),
    bundledSource("@universe/gamemode-checkpoint-race"),
  ]);
  const runtime = await bootRuntime(host, { ...circuit, rules });
  open.push({ host, runtime });
  const player = runtime.spawnPlayer();
  return { host, runtime, player };
}

const position = (rt: Runtime, e: number) => rt.world.require(e, Transform).position;
const teleport = (rt: Runtime, e: number, p: Vec3) => rt.physics.getCharacter(e)!.setPosition(p);
const input = (rt: Runtime, move: { x: number; y: number }, yaw = 0) =>
  rt.world.requireResource(PlayerInputs).set(LOCAL_PLAYER, { move, jump: false, sprint: false, yaw });

describe("checkpoint-race Game Mode in the Circuit world", () => {
  it("loads without orphans and shows the countdown while holding the player at the start", async () => {
    const { host, runtime, player } = await boot();
    expect(runtime.loadReport.orphaned).toEqual([]);
    expect(host.match).toEqual({ mode: "checkpoint-race", status: "running" });
    input(runtime, { x: 0, y: 1 });
    await run(runtime, host, 90);
    expect(Math.hypot(position(runtime, player)[0], position(runtime, player)[2])).toBeLessThan(0.6);
    const hud = host.ui().find((u) => u.pluginId === "checkpoint-race")?.hud;
    expect(hud).toMatchObject({
      type: "stack",
      children: [
        { type: "text", variant: "title" },
        { type: "text", text: "Get ready" },
      ],
    });

    await run(runtime, host, 150); // end of the countdown (3 s) and one second of running
    expect(position(runtime, player)[2]).toBeGreaterThan(2);
  });

  it("ends with a victory, time and splits when the rings are passed in order", async () => {
    const { host, runtime, player } = await boot({ ...circuit.rules, countdown: 0 });
    await run(runtime, host, 30);
    // Skipping the order does not count: reaching the finish first does not end the race.
    teleport(runtime, player, RINGS[3]!);
    await run(runtime, host, 10);
    expect(host.match.status).toBe("running");

    for (const ring of RINGS) {
      teleport(runtime, player, ring);
      await run(runtime, host, 20);
    }
    await run(runtime, host, 2);
    const match = host.match;
    expect(match.status).toBe("ended");
    expect(match.result?.winners).toEqual(["local"]);
    expect(match.result?.reason).toBe("Finish reached");
    expect(match.result?.details?.map((d) => d.label)).toEqual(["Ring 1", "Ring 2", "Ring 3", "Ring 4"]);
    const hud = host.ui().find((u) => u.pluginId === "checkpoint-race")?.hud;
    expect(hud).toMatchObject({
      children: [{ text: "Finish" }, { type: "timer", until: expect.any(Number) }],
    });
    // The finish is passed ~100 ticks after the start (30 + 10 + 3×20), ±2 because of the one-tick latency.
    expect(match.result!.time!).toBeGreaterThan(97 / 60);
    expect(match.result!.time!).toBeLessThan(103 / 60);
  });

  it("each player sees their next ring and stops receiving the HUD after leaving", async () => {
    const { host, runtime } = await boot({ ...circuit.rules, countdown: 0 });
    const other = runtime.spawnPlayer("P2");
    await run(runtime, host, 5);
    teleport(runtime, other, RINGS[0]!);
    await run(runtime, host, 8);
    expect(JSON.stringify(host.ui("P2"))).toContain("Ring 2/4");
    expect(JSON.stringify(host.ui())).toContain("Ring 1/4");
    runtime.world.destroy(other);
    await run(runtime, host, 4);
    expect(JSON.stringify(host.ui("P2"))).not.toContain("Ring 2/4");
  });
  it("if the time limit runs out, the match ends without a winner", async () => {
    const { host, runtime } = await boot({ laps: 1, countdown: 0, timeLimit: 1 });
    await run(runtime, host, 75);
    expect(host.match.result).toMatchObject({ winners: [], reason: "Time's up" });
  });

  it("the jump pad makes it possible to reach the third ring's high platform", async () => {
    const { host, runtime, player } = await boot({ ...circuit.rules, countdown: 0 });
    await run(runtime, host, 5);
    teleport(runtime, player, [24, 1.2, 16.5]);
    await run(runtime, host, 20); // settles in front of the jump pad
    input(runtime, { x: 0, y: 1 }, Math.PI); // toward -Z: jump pad and then high platform
    let peak = 0;
    await run(runtime, host, 150, () => {
      const [, y, z] = position(runtime, player);
      peak = Math.max(peak, y);
      if (z < 11) input(runtime, { x: 0, y: 0 }); // already on the high platform: release
    });
    expect(peak).toBeGreaterThan(3.5);
    const [x, y, z] = position(runtime, player);
    expect(Math.abs(x - 24)).toBeLessThan(3);
    expect(z).toBeGreaterThan(7);
    expect(z).toBeLessThan(13);
    expect(y).toBeGreaterThan(2.7); // standing on the high platform (top face at 2 m)
  });
});
