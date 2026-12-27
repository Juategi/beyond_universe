import { Transform, type Runtime } from "@universe/engine";
import { afterEach, describe, expect, it } from "vitest";
import type { PluginHost } from "../host.js";
import { bootRuntime, nodeHost, run, source, testWorld } from "./helpers.js";

const open: { host: PluginHost; runtime?: Runtime }[] = [];
afterEach(() => {
  for (const { host, runtime } of open.splice(0)) {
    host.dispose();
    runtime?.dispose();
  }
});

async function setup(sources: ReturnType<typeof source>[], options: Parameters<typeof nodeHost>[0] = {}) {
  const host = await nodeHost(options);
  await host.load(sources);
  const runtime = await bootRuntime(host, testWorld());
  open.push({ host, runtime });
  return { host, runtime };
}

const counter = source(
  "counter",
  `{ systems: [{ name: "count", queries: {}, onTick(ctx) { if (ctx.tick % 10 === 0) ctx.log("alive", ctx.tick); } }] }`,
);

describe("plugin isolation", () => {
  it("an infinite loop in onTick stops only that plugin; the world and the other plugins carry on", async () => {
    const loop = source("loop", `{ systems: [{ name: "s", queries: {}, onTick() { while (true) {} } }] }`);
    const { host, runtime } = await setup([loop, counter], { hangTimeoutMs: 250 });
    const started = performance.now();
    await run(runtime, host, 3);
    expect(performance.now() - started).toBeLessThan(2000);

    const bad = host.plugin("loop")!;
    expect(bad.status).toBe("crashed");
    expect(bad.reason).toMatch(/infinite loop/);
    await run(runtime, host, 30);
    expect(runtime.scheduler.tickCount).toBe(33);
    const good = host.plugin("counter")!;
    expect(good.status).toBe("active");
    expect(good.stats.ticks).toBeGreaterThanOrEqual(32);
  });

  it("the render loop watchdog detects the hang without waiting for idle()", async () => {
    const loop = source("loop", `{ systems: [{ name: "s", queries: {}, onTick() { while (true) {} } }] }`);
    const { host, runtime } = await setup([loop], { hangTimeoutMs: 100 });
    runtime.step(1);
    await new Promise((r) => setTimeout(r, 150));
    runtime.step(1); // the "pre" phase checks the deadlines
    expect(host.plugin("loop")?.status).toBe("crashed");
  });

  it("an infinite loop in onLoad makes the load fail without blocking the others", async () => {
    const loop = source("endless-load", `{ onLoad() { while (true) {} } }`);
    // Leeway for the healthy plugin to start its worker on a slow CI machine.
    const host = await nodeHost({ loadTimeoutMs: 2000 });
    open.push({ host });
    await host.load([loop, counter]);
    expect(host.plugin("endless-load")?.status).toBe("failed");
    expect(host.plugin("endless-load")?.reason).toMatch(/onLoad/);
    expect(host.plugin("counter")?.status).toBe("active");
  });

  it("warns and then disables a plugin that continuously exceeds its budget", async () => {
    const slow = source(
      "slow",
      `{ systems: [{ name: "s", queries: {}, onTick() { const end = performance.now() + 4; while (performance.now() < end) {} } }] }`,
      { limits: { tickBudgetMs: 1 } },
    );
    const { host, runtime } = await setup([slow], { budget: { warnAfter: 3, disableAfter: 8 } });
    const statuses: string[] = [];
    await run(runtime, host, 12, () => statuses.push(host.plugin("slow")!.status));
    expect(statuses).toContain("warning");
    expect(statuses.at(-1)).toBe("disabled");
    expect(host.plugin("slow")?.reason).toMatch(/budget/);
  });

  it("disables a plugin that throws errors on every tick and keeps the message", async () => {
    const thrower = source(
      "broken",
      `{ systems: [{ name: "s", queries: {}, onTick() { throw new Error("something went wrong"); } }] }`,
    );
    const { host, runtime } = await setup([thrower], { maxErrorTicks: 5 });
    await run(runtime, host, 8);
    const info = host.plugin("broken")!;
    expect(info.status).toBe("disabled");
    expect(info.logs.some((l) => l.message.includes("something went wrong"))).toBe(true);
  });

  it("the sandbox does not expose the network or system modules", async () => {
    const probe = source(
      "probe",
      `{ onLoad(ctx) { ctx.log("fetch:" + typeof fetch, "ws:" + typeof WebSocket, "xhr:" + typeof XMLHttpRequest); } }`,
    );
    const fs = source("files", `(() => { require("node:fs"); return {}; })()`);
    const host = await nodeHost();
    open.push({ host });
    await host.load([probe, fs]);
    expect(host.plugin("probe")?.logs[0]?.message).toBe("fetch:undefined ws:undefined xhr:undefined");
    expect(host.plugin("files")?.status).toBe("failed");
    expect(host.plugin("files")?.reason).toMatch(/Module not allowed/);
  });

  it("plugins cannot write to the world during onLoad", async () => {
    const early = source("early", `{ onLoad(ctx) { ctx.world.create({}); } }`, {
      permissions: ["world.write:own"],
    });
    const host = await nodeHost();
    open.push({ host });
    await host.load([early]);
    expect(host.plugin("early")?.reason).toMatch(/not available in onLoad/);
  });

  it("rejects components that plugin.json does not declare and unsupported schemas", async () => {
    const undeclared = source(
      "undeclared",
      `{ components: { Thing: component(z.object({ a: z.number() })) } }`,
    );
    const regex = source(
      "regex",
      `{ components: { Text: component(z.object({ s: z.string().regex(/a+/) })) } }`,
      {
        components: ["regex:Text"],
      },
    );
    const host = await nodeHost();
    open.push({ host });
    await host.load([undeclared, regex]);
    expect(host.plugin("undeclared")?.reason).toMatch(/not in plugin.json/);
    expect(host.plugin("regex")?.reason).toMatch(/pattern/);
  });

  it("refuses to run code that does not match its integrity hash", async () => {
    const host = await nodeHost();
    open.push({ host });
    await host.load([{ ...counter, integrity: "sha256-AAAA" }]);
    expect(host.plugin("counter")?.status).toBe("failed");
    expect(host.plugin("counter")?.reason).toMatch(/integrity/);
  });

  it("the character keeps moving normally even if a plugin is hung", async () => {
    const loop = source("loop", `{ systems: [{ name: "s", queries: {}, onTick() { while (true) {} } }] }`);
    const { host, runtime } = await setup([loop], { hangTimeoutMs: 200 });
    const player = runtime.spawnPlayer();
    await run(runtime, host, 120);
    const y = runtime.world.require(player, Transform).position[1];
    expect(y).toBeGreaterThan(0.8);
    expect(y).toBeLessThan(1.2);
  });
});
