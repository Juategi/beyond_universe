import type { Runtime } from "@universe/engine";
import { afterEach, describe, expect, it } from "vitest";
import { PluginHost } from "../host.js";
import { bootRuntime, FakeSandbox, manifest, nodeHost, READY, run, source, testWorld } from "./helpers.js";

const open: { host: PluginHost; runtime?: Runtime }[] = [];
afterEach(() => {
  for (const { host, runtime } of open.splice(0)) {
    host.dispose();
    runtime?.dispose();
  }
});

/** Game Mode de prueba: gana el primer jugador tras `target` ticks; muestra HUD y un botón. */
const modeBody = `(() => {
  let target = 0, ticks = 0;
  return {
    rules: z.object({ target: z.number().int().min(1).max(100).default(5).meta({ title: "Objetivo" }) }),
    onStart(ctx, rules) { target = rules.target; ctx.log("start", target); ctx.ui.setScreen({ type: "button", label: "Otra", action: "otra" }); },
    onPlayerJoin(ctx, p) { ctx.log("join", p.id); },
    onUiAction(ctx, action, player) { ctx.log("accion", action, player); },
    systems: [{ name: "cuenta", queries: {}, onTick(ctx) {
      ticks++;
      ctx.ui.setHud({ type: "stack", children: [{ type: "text", text: "Ticks " + ticks }, { type: "timer", since: 0 }] });
    } }],
    checkVictory(ctx) {
      if (ticks < target) return null;
      const [first] = ctx.players.list();
      return { winners: first ? [first.id] : [], reason: "Objetivo cumplido", time: ticks * ctx.fixedDt };
    },
    onEnd(ctx, result) { ctx.log("fin", result.reason); },
  };
})()`;

const modeSource = (extra = {}) =>
  source("modo", modeBody, {
    kind: "gamemode",
    permissions: ["players.read", "ui.hud", "ui.panel"],
    ...extra,
  });

async function boot(rules: Record<string, unknown> = {}, sources = [modeSource()]) {
  const host = await nodeHost({ gameMode: { id: "modo", rules } });
  await host.load(sources);
  const runtime = await bootRuntime(host, testWorld());
  open.push({ host, runtime });
  return { host, runtime };
}

const messages = (host: PluginHost, id = "modo") => host.plugin(id)!.logs.map((l) => l.message);

describe("Game Modes", () => {
  it("recorre el ciclo de partida: reglas, jugadores, HUD, victoria y fin", async () => {
    const { host, runtime } = await boot({ target: 3 });
    expect(host.match).toEqual({ mode: "modo", status: "running" });
    runtime.spawnPlayer();
    await run(runtime, host, 6);

    expect(messages(host)).toEqual(
      expect.arrayContaining(["start 3", "join local", "fin Objetivo cumplido"]),
    );
    expect(host.match.status).toBe("ended");
    expect(host.match.result).toMatchObject({ winners: ["local"], reason: "Objetivo cumplido" });
    expect(host.match.result?.time).toBeCloseTo(3 / 60, 5);
    // La respuesta de cada tick se aplica al principio del siguiente: tras 6 ticks se ve la del 5.º.
    const ui = host.ui().find((u) => u.pluginId === "modo")!;
    expect(ui.hud).toMatchObject({
      type: "stack",
      children: [{ type: "text", text: "Ticks 5" }, { type: "timer" }],
    });
  });

  it("aplica los valores por defecto de las reglas y expone su esquema", async () => {
    const { host, runtime } = await boot();
    await run(runtime, host, 2);
    expect(messages(host)).toContain("start 5");
    const rules = host.describeRules();
    expect(rules?.type === "object" && rules.properties.target?.title).toBe("Objetivo");
  });

  it("unas reglas no válidas impiden cargar el Game Mode y la partida queda como fallida", async () => {
    const { host } = await boot({ target: 0 });
    expect(host.plugin("modo")?.status).toBe("failed");
    expect(host.plugin("modo")?.reason).toMatch(/Reglas no válidas: target/);
    expect(host.match.status).toBe("failed");
  });

  it("no carga un Game Mode que el mundo no ha elegido", async () => {
    const host = await nodeHost();
    open.push({ host });
    await host.load([modeSource()]);
    expect(host.plugin("modo")?.reason).toMatch(/no usa este Game Mode/);
    expect(host.match).toEqual({ mode: null, status: "none" });
  });

  it("los botones de la UI llegan al plugin; las acciones que no muestra se ignoran", async () => {
    const { host, runtime } = await boot({ target: 100 });
    await run(runtime, host, 2);
    expect(host.uiAction("modo", "otra")).toBe(true);
    expect(host.uiAction("modo", "inventada")).toBe(false);
    await run(runtime, host, 2);
    expect(messages(host)).toContain("accion otra local");
  });

  it("sin ui.hud la API lanza CapabilityError", async () => {
    const { host, runtime } = await boot({}, [modeSource({ permissions: ["players.read"] })]);
    await run(runtime, host, 2);
    expect(messages(host).some((m) => m.includes("Falta la capacidad ui.panel"))).toBe(true);
    expect(host.ui()).toEqual([]);
  });
});

describe("Game Modes: validación en el host", () => {
  async function hostile(
    kind: "system" | "gamemode",
    permissions: string[],
    result: Record<string, unknown>,
  ) {
    let sent = false;
    const sandbox = new FakeSandbox((m) => {
      if (m.t === "load") return READY;
      if (m.t !== "tick") return undefined;
      const extra = sent ? {} : result;
      sent = true;
      return { t: "result", tick: m.tick, cpuMs: 0, commands: [], logs: [], errors: [], ...extra };
    });
    const host = new PluginHost({
      createSandbox: () => sandbox,
      ...(kind === "gamemode" ? { gameMode: { id: "falso", rules: {} } } : {}),
    });
    await host.load([{ manifest: manifest("falso", { kind, permissions }), code: "" }]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 3);
    return host;
  }

  it("un plugin que no es el Game Mode no puede declarar un resultado", async () => {
    const host = await hostile("system", [], { victory: { winners: ["local"], reason: "Gané yo" } });
    expect(host.match.status).toBe("none");
    expect(host.plugin("falso")?.stats.rejected).toBe(1);
  });

  it("rechaza UI sin capacidad, mal formada o demasiado grande", async () => {
    const noCap = await hostile("system", [], { ui: { hud: { type: "text", text: "hola" } } });
    expect(noCap.ui()).toEqual([]);
    expect(noCap.plugin("falso")!.logs.at(-1)?.message).toMatch(/falta la capacidad ui.hud/);

    const script = await hostile("system", ["ui.hud"], { ui: { hud: { type: "html", html: "<script>" } } });
    expect(script.ui()).toEqual([]);

    let deep: Record<string, unknown> = { type: "text", text: "x" };
    for (let i = 0; i < 8; i++) deep = { type: "stack", children: [deep] };
    const tooDeep = await hostile("system", ["ui.hud"], { ui: { hud: deep } });
    expect(tooDeep.ui()).toEqual([]);
    expect(tooDeep.plugin("falso")!.logs.at(-1)?.message).toMatch(/niveles/);
  });

  it("valida el resultado de la partida", async () => {
    const host = await hostile("gamemode", [], { victory: { winners: "todos" } });
    expect(host.match.status).toBe("running");
  });
});
