import { LOCAL_PLAYER, PlayerInputs, Transform, type Runtime, type Vec3 } from "@universe/engine";
import circuito from "@universe/worlds/circuito.world.json" with { type: "json" };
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

const RINGS = circuito.entities
  .filter((e) => "checkpoint-race:Checkpoint" in e.components)
  .map((e) => (e.components["core:Transform"] as unknown as { data: { position: Vec3 } }).data.position);

async function boot(rules: Record<string, unknown> = circuito.rules) {
  const host = await nodeHost({ gameMode: { id: "checkpoint-race", rules } });
  await host.load([
    bundledSource("@universe/plugin-jump-pads"),
    bundledSource("@universe/gamemode-checkpoint-race"),
  ]);
  const runtime = await bootRuntime(host, { ...circuito, rules });
  open.push({ host, runtime });
  const player = runtime.spawnPlayer();
  return { host, runtime, player };
}

const position = (rt: Runtime, e: number) => rt.world.require(e, Transform).position;
const teleport = (rt: Runtime, e: number, p: Vec3) => rt.physics.getCharacter(e)!.setPosition(p);
const input = (rt: Runtime, move: { x: number; y: number }, yaw = 0) =>
  rt.world.requireResource(PlayerInputs).set(LOCAL_PLAYER, { move, jump: false, sprint: false, yaw });

describe("Game Mode checkpoint-race en el mundo Circuito", () => {
  it("carga sin huérfanos y muestra la cuenta atrás reteniendo al jugador en la salida", async () => {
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
        { type: "text", text: "Prepárate" },
      ],
    });

    await run(runtime, host, 150); // fin de la cuenta atrás (3 s) y un segundo corriendo
    expect(position(runtime, player)[2]).toBeGreaterThan(2);
  });

  it("termina con victoria, tiempo y parciales al pasar los anillos en orden", async () => {
    const { host, runtime, player } = await boot({ ...circuito.rules, countdown: 0 });
    await run(runtime, host, 30);
    // Saltarse el orden no cuenta: la meta primero no termina la carrera.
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
    expect(match.result?.reason).toBe("Meta alcanzada");
    expect(match.result?.details?.map((d) => d.label)).toEqual([
      "Anillo 1",
      "Anillo 2",
      "Anillo 3",
      "Anillo 4",
    ]);
    const hud = host.ui().find((u) => u.pluginId === "checkpoint-race")?.hud;
    expect(hud).toMatchObject({ children: [{ text: "Meta" }, { type: "timer", until: expect.any(Number) }] });
    // La meta se pasa ~100 ticks después de la salida (30 + 10 + 3×20), ±2 por la latencia de un tick.
    expect(match.result!.time!).toBeGreaterThan(97 / 60);
    expect(match.result!.time!).toBeLessThan(103 / 60);
  });

  it("cada jugador ve su siguiente anillo y al salir deja de recibir HUD", async () => {
    const { host, runtime } = await boot({ ...circuito.rules, countdown: 0 });
    const other = runtime.spawnPlayer("P2");
    await run(runtime, host, 5);
    teleport(runtime, other, RINGS[0]!);
    await run(runtime, host, 8);
    expect(JSON.stringify(host.ui("P2"))).toContain("Anillo 2/4");
    expect(JSON.stringify(host.ui())).toContain("Anillo 1/4");
    runtime.world.destroy(other);
    await run(runtime, host, 4);
    expect(JSON.stringify(host.ui("P2"))).not.toContain("Anillo 2/4");
  });
  it("si se agota el tiempo límite, la partida termina sin ganador", async () => {
    const { host, runtime } = await boot({ laps: 1, countdown: 0, timeLimit: 1 });
    await run(runtime, host, 75);
    expect(host.match.result).toMatchObject({ winners: [], reason: "Tiempo agotado" });
  });

  it("la plataforma de salto permite subir a la plataforma alta del tercer anillo", async () => {
    const { host, runtime, player } = await boot({ ...circuito.rules, countdown: 0 });
    await run(runtime, host, 5);
    teleport(runtime, player, [24, 1.2, 16.5]);
    await run(runtime, host, 20); // se posa delante de la plataforma de salto
    input(runtime, { x: 0, y: 1 }, Math.PI); // hacia -Z: plataforma de salto y luego plataforma alta
    let peak = 0;
    await run(runtime, host, 150, () => {
      const [, y, z] = position(runtime, player);
      peak = Math.max(peak, y);
      if (z < 11) input(runtime, { x: 0, y: 0 }); // ya está sobre la plataforma alta: suelta
    });
    expect(peak).toBeGreaterThan(3.5);
    const [x, y, z] = position(runtime, player);
    expect(Math.abs(x - 24)).toBeLessThan(3);
    expect(z).toBeGreaterThan(7);
    expect(z).toBeLessThan(13);
    expect(y).toBeGreaterThan(2.7); // de pie sobre la plataforma alta (cara superior a 2 m)
  });
});
