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

/** Test Game Mode: the first player wins after `target` ticks; shows a HUD and a button. */
const modeBody = `(() => {
  let target = 0, ticks = 0;
  return {
    rules: z.object({ target: z.number().int().min(1).max(100).default(5).meta({ title: "Goal" }) }),
    onStart(ctx, rules) { target = rules.target; ctx.log("start", target); ctx.ui.setScreen({ type: "button", label: "Again", action: "again" }); },
    onPlayerJoin(ctx, p) { ctx.log("join", p.id); },
    onUiAction(ctx, action, player) { ctx.log("action", action, player); },
    systems: [{ name: "count", queries: {}, onTick(ctx) {
      ticks++;
      ctx.ui.setHud({ type: "stack", children: [{ type: "text", text: "Ticks " + ticks }, { type: "timer", since: 0 }] });
    } }],
    checkVictory(ctx) {
      if (ticks < target) return null;
      const [first] = ctx.players.list();
      return { winners: first ? [first.id] : [], reason: "Goal reached", time: ticks * ctx.fixedDt };
    },
    onEnd(ctx, result) { ctx.log("end", result.reason); },
  };
})()`;

const modeSource = (extra = {}) =>
  source("mode", modeBody, {
    kind: "gamemode",
    permissions: ["players.read", "ui.hud", "ui.panel"],
    ...extra,
  });

async function boot(rules: Record<string, unknown> = {}, sources = [modeSource()]) {
  const host = await nodeHost({ gameMode: { id: "mode", rules } });
  await host.load(sources);
  const runtime = await bootRuntime(host, testWorld());
  open.push({ host, runtime });
  return { host, runtime };
}

const messages = (host: PluginHost, id = "mode") => host.plugin(id)!.logs.map((l) => l.message);

describe("Game Modes", () => {
  it("goes through the match lifecycle: rules, players, HUD, victory and end", async () => {
    const { host, runtime } = await boot({ target: 3 });
    expect(host.match).toEqual({ mode: "mode", status: "running" });
    runtime.spawnPlayer();
    await run(runtime, host, 6);

    expect(messages(host)).toEqual(expect.arrayContaining(["start 3", "join local", "end Goal reached"]));
    expect(host.match.status).toBe("ended");
    expect(host.match.result).toMatchObject({ winners: ["local"], reason: "Goal reached" });
    expect(host.match.result?.time).toBeCloseTo(3 / 60, 5);
    // The response to each tick is applied at the start of the next one: after 6 ticks, the 5th is visible.
    const ui = host.ui().find((u) => u.pluginId === "mode")!;
    expect(ui.hud).toMatchObject({
      type: "stack",
      children: [{ type: "text", text: "Ticks 5" }, { type: "timer" }],
    });
  });

  it("applies the default values of the rules and exposes their schema", async () => {
    const { host, runtime } = await boot();
    await run(runtime, host, 2);
    expect(messages(host)).toContain("start 5");
    const rules = host.describeRules();
    expect(rules?.type === "object" && rules.properties.target?.title).toBe("Goal");
  });

  it("invalid rules prevent the Game Mode from loading and the match is marked as failed", async () => {
    const { host } = await boot({ target: 0 });
    expect(host.plugin("mode")?.status).toBe("failed");
    expect(host.plugin("mode")?.reason).toMatch(/Invalid rules: target/);
    expect(host.match.status).toBe("failed");
  });

  it("does not load a Game Mode the world has not chosen", async () => {
    const host = await nodeHost();
    open.push({ host });
    await host.load([modeSource()]);
    expect(host.plugin("mode")?.reason).toMatch(/does not use this Game Mode/);
    expect(host.match).toEqual({ mode: null, status: "none" });
  });

  it("UI buttons reach the plugin; actions it is not showing are ignored", async () => {
    const { host, runtime } = await boot({ target: 100 });
    await run(runtime, host, 2);
    expect(host.uiAction("mode", "again")).toBe(true);
    expect(host.uiAction("mode", "invented")).toBe(false);
    await run(runtime, host, 2);
    expect(messages(host)).toContain("action again local");
  });

  it("without ui.hud the API throws CapabilityError", async () => {
    const { host, runtime } = await boot({}, [modeSource({ permissions: ["players.read"] })]);
    await run(runtime, host, 2);
    expect(messages(host).some((m) => m.includes("Missing capability ui.panel"))).toBe(true);
    expect(host.ui()).toEqual([]);
  });
});

describe("Game Modes: validation in the host", () => {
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
      ...(kind === "gamemode" ? { gameMode: { id: "fake", rules: {} } } : {}),
    });
    await host.load([{ manifest: manifest("fake", { kind, permissions }), code: "" }]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 3);
    return host;
  }

  it("a plugin that is not the Game Mode cannot declare a result", async () => {
    const host = await hostile("system", [], { victory: { winners: ["local"], reason: "I won" } });
    expect(host.match.status).toBe("none");
    expect(host.plugin("fake")?.stats.rejected).toBe(1);
  });

  it("rejects UI without the capability, malformed or too large", async () => {
    const noCap = await hostile("system", [], { ui: { hud: { type: "text", text: "hello" } } });
    expect(noCap.ui()).toEqual([]);
    expect(noCap.plugin("fake")!.logs.at(-1)?.message).toMatch(/missing capability ui.hud/);

    const script = await hostile("system", ["ui.hud"], { ui: { hud: { type: "html", html: "<script>" } } });
    expect(script.ui()).toEqual([]);

    let deep: Record<string, unknown> = { type: "text", text: "x" };
    for (let i = 0; i < 8; i++) deep = { type: "stack", children: [deep] };
    const tooDeep = await hostile("system", ["ui.hud"], { ui: { hud: deep } });
    expect(tooDeep.ui()).toEqual([]);
    expect(tooDeep.plugin("fake")!.logs.at(-1)?.message).toMatch(/levels/);
  });

  it("validates the match result", async () => {
    const host = await hostile("gamemode", [], { victory: { winners: "everyone" } });
    expect(host.match.status).toBe("running");
  });
});
