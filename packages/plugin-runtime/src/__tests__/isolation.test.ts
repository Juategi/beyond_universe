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
  "contador",
  `{ systems: [{ name: "cuenta", queries: {}, onTick(ctx) { if (ctx.tick % 10 === 0) ctx.log("vivo", ctx.tick); } }] }`,
);

describe("aislamiento de plugins", () => {
  it("un bucle infinito en onTick detiene solo ese plugin; el mundo y los demás plugins siguen", async () => {
    const loop = source("bucle", `{ systems: [{ name: "s", queries: {}, onTick() { while (true) {} } }] }`);
    const { host, runtime } = await setup([loop, counter], { hangTimeoutMs: 250 });
    const started = performance.now();
    await run(runtime, host, 3);
    expect(performance.now() - started).toBeLessThan(2000);

    const bad = host.plugin("bucle")!;
    expect(bad.status).toBe("crashed");
    expect(bad.reason).toMatch(/bucle infinito/);
    await run(runtime, host, 30);
    expect(runtime.scheduler.tickCount).toBe(33);
    const good = host.plugin("contador")!;
    expect(good.status).toBe("active");
    expect(good.stats.ticks).toBeGreaterThanOrEqual(32);
  });

  it("el vigilante del bucle de render detecta el bloqueo sin esperar a idle()", async () => {
    const loop = source("bucle", `{ systems: [{ name: "s", queries: {}, onTick() { while (true) {} } }] }`);
    const { host, runtime } = await setup([loop], { hangTimeoutMs: 100 });
    runtime.step(1);
    await new Promise((r) => setTimeout(r, 150));
    runtime.step(1); // la fase «pre» comprueba los plazos
    expect(host.plugin("bucle")?.status).toBe("crashed");
  });

  it("un bucle infinito en onLoad hace fallar la carga sin bloquear a los demás", async () => {
    const loop = source("carga-eterna", `{ onLoad() { while (true) {} } }`);
    // Margen para que el plugin sano arranque su worker en una máquina de CI lenta.
    const host = await nodeHost({ loadTimeoutMs: 2000 });
    open.push({ host });
    await host.load([loop, counter]);
    expect(host.plugin("carga-eterna")?.status).toBe("failed");
    expect(host.plugin("carga-eterna")?.reason).toMatch(/onLoad/);
    expect(host.plugin("contador")?.status).toBe("active");
  });

  it("avisa y luego desactiva a un plugin que supera su presupuesto de forma continuada", async () => {
    const slow = source(
      "lento",
      `{ systems: [{ name: "s", queries: {}, onTick() { const end = performance.now() + 4; while (performance.now() < end) {} } }] }`,
      { limits: { tickBudgetMs: 1 } },
    );
    const { host, runtime } = await setup([slow], { budget: { warnAfter: 3, disableAfter: 8 } });
    const statuses: string[] = [];
    await run(runtime, host, 12, () => statuses.push(host.plugin("lento")!.status));
    expect(statuses).toContain("warning");
    expect(statuses.at(-1)).toBe("disabled");
    expect(host.plugin("lento")?.reason).toMatch(/presupuesto/);
  });

  it("desactiva a un plugin que lanza errores en cada tick y guarda el mensaje", async () => {
    const thrower = source(
      "roto",
      `{ systems: [{ name: "s", queries: {}, onTick() { throw new Error("algo salió mal"); } }] }`,
    );
    const { host, runtime } = await setup([thrower], { maxErrorTicks: 5 });
    await run(runtime, host, 8);
    const info = host.plugin("roto")!;
    expect(info.status).toBe("disabled");
    expect(info.logs.some((l) => l.message.includes("algo salió mal"))).toBe(true);
  });

  it("el sandbox no expone red ni módulos del sistema", async () => {
    const probe = source(
      "sonda",
      `{ onLoad(ctx) { ctx.log("fetch:" + typeof fetch, "ws:" + typeof WebSocket, "xhr:" + typeof XMLHttpRequest); } }`,
    );
    const fs = source("archivos", `(() => { require("node:fs"); return {}; })()`);
    const host = await nodeHost();
    open.push({ host });
    await host.load([probe, fs]);
    expect(host.plugin("sonda")?.logs[0]?.message).toBe("fetch:undefined ws:undefined xhr:undefined");
    expect(host.plugin("archivos")?.status).toBe("failed");
    expect(host.plugin("archivos")?.reason).toMatch(/Módulo no permitido/);
  });

  it("los plugins no pueden escribir en el mundo durante onLoad", async () => {
    const early = source("temprano", `{ onLoad(ctx) { ctx.world.create({}); } }`, {
      permissions: ["world.write:own"],
    });
    const host = await nodeHost();
    open.push({ host });
    await host.load([early]);
    expect(host.plugin("temprano")?.reason).toMatch(/no está disponible en onLoad/);
  });

  it("rechaza componentes que no declara plugin.json y esquemas no admitidos", async () => {
    const undeclared = source(
      "sin-declarar",
      `{ components: { Cosa: component(z.object({ a: z.number() })) } }`,
    );
    const regex = source(
      "regex",
      `{ components: { Texto: component(z.object({ s: z.string().regex(/a+/) })) } }`,
      {
        components: ["regex:Texto"],
      },
    );
    const host = await nodeHost();
    open.push({ host });
    await host.load([undeclared, regex]);
    expect(host.plugin("sin-declarar")?.reason).toMatch(/no está en plugin.json/);
    expect(host.plugin("regex")?.reason).toMatch(/pattern/);
  });

  it("se niega a ejecutar código que no coincide con su huella de integridad", async () => {
    const host = await nodeHost();
    open.push({ host });
    await host.load([{ ...counter, integrity: "sha256-AAAA" }]);
    expect(host.plugin("contador")?.status).toBe("failed");
    expect(host.plugin("contador")?.reason).toMatch(/integridad/);
  });

  it("el personaje sigue moviéndose con normalidad aunque un plugin esté colgado", async () => {
    const loop = source("bucle", `{ systems: [{ name: "s", queries: {}, onTick() { while (true) {} } }] }`);
    const { host, runtime } = await setup([loop], { hangTimeoutMs: 200 });
    const player = runtime.spawnPlayer();
    await run(runtime, host, 120);
    const y = runtime.world.require(player, Transform).position[1];
    expect(y).toBeGreaterThan(0.8);
    expect(y).toBeLessThan(1.2);
  });
});
