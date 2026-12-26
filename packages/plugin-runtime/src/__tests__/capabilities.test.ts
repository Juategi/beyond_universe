import { Name, Transform, type Runtime } from "@universe/engine";
import { afterEach, describe, expect, it } from "vitest";
import { PluginHost } from "../host.js";
import {
  bootRuntime,
  entity,
  FakeSandbox,
  manifest,
  nodeHost,
  READY,
  run,
  source,
  testWorld,
} from "./helpers.js";

const open: { host: PluginHost; runtime?: Runtime }[] = [];
afterEach(() => {
  for (const { host, runtime } of open.splice(0)) {
    host.dispose();
    runtime?.dispose();
  }
});

/** Host con un único plugin hostil que, en el primer tick, envía `commands` saltándose el SDK. */
async function hostile(permissions: string[], commands: unknown[], extra: Record<string, unknown> = {}) {
  let sent = false;
  const sandbox = new FakeSandbox((m) => {
    if (m.t === "load") return READY;
    if (m.t === "tick") {
      const reply = {
        t: "result",
        tick: m.tick,
        cpuMs: 0.1,
        commands: sent ? [] : commands,
        logs: [],
        errors: [],
      };
      sent = true;
      return reply;
    }
    return undefined;
  });
  const host = new PluginHost({
    createSandbox: () => sandbox,
    ...(extra.kind === "gamemode" ? { gameMode: { id: "hostil", rules: {} } } : {}),
  });
  await host.load([{ manifest: manifest("hostil", { permissions, ...extra }), code: "" }]);
  const runtime = await bootRuntime(host, testWorld());
  open.push({ host, runtime });
  const player = runtime.spawnPlayer();
  await run(runtime, host, 3);
  return { host, runtime, player, sandbox, info: () => host.plugin("hostil")! };
}

const rejections = (info: ReturnType<PluginHost["plugins"]>[number]) =>
  info.logs.filter((l) => l.message.startsWith("Comando rechazado")).map((l) => l.message);

describe("capacidades denegadas (validación en el host)", () => {
  it("solo difunde avisos autorizados y limita la frecuencia por plugin", async () => {
    const messages: string[] = [];
    const host = await nodeHost({ onBroadcast: (id, text) => messages.push(id + " " + text) });
    const code = '{systems:[{name:"avisos",queries:{},onTick(ctx){ctx.net.broadcast("Salida")}}]}';
    await host.load([source("avisos", code, { permissions: ["net.broadcast"] })]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 5);
    expect(messages).toEqual(["avisos Salida"]);
    expect(host.plugin("avisos")!.stats.rejected).toBeGreaterThan(0);
    const { info } = await hostile([], [{ op: "broadcast", message: "Sin permiso" }]);
    expect(rejections(info())).toContain("Comando rechazado (broadcast): falta la capacidad net.broadcast");
  });
  it("sin physics.impulse no se puede lanzar a nadie, aunque se envíe el comando a mano", async () => {
    const { info, runtime, player, host } = await hostile(
      ["world.read"],
      [{ op: "addVelocity", entity: 3, v: [0, 30, 0] }],
    );
    expect(rejections(info())).toEqual([
      "Comando rechazado (addVelocity): falta la capacidad physics.impulse",
    ]);
    let peak = 0;
    await run(runtime, host, 60, () => {
      peak = Math.max(peak, runtime.world.require(player, Transform).position[1]);
    });
    expect(peak).toBeLessThan(1.5);
  });

  it("world.write:own permite crear y modificar lo propio, pero no lo del mundo", async () => {
    const { info, runtime } = await hostile(
      ["world.write:own"],
      [
        { op: "create", ref: -1, components: { "core:Name": { value: "mío" } } },
        { op: "set", entity: -1, component: "core:Name", data: { value: "sigue siendo mío" } },
        { op: "set", entity: 1, component: "core:Name", data: { value: "suelo robado" } },
        { op: "destroy", entity: 2 },
        { op: "remove", entity: 1, component: "core:PhysicsBody" },
      ],
    );
    const names = runtime.world.query(Name).map((e) => runtime.world.require(e, Name).value);
    expect(names).toContain("sigue siendo mío");
    expect(names).toContain("Suelo");
    expect(names).not.toContain("suelo robado");
    expect(runtime.world.exists(2)).toBe(true);
    expect(rejections(info())).toHaveLength(3);
    expect(rejections(info())[0]).toMatch(/no es del plugin/);
    // Las entidades de un plugin no se guardan con el mundo.
    expect(runtime.save().entities.map((e) => e.id)).toEqual([1, 2]);
  });

  it("world.write:own también permite modificar entidades que llevan un componente del plugin", async () => {
    let sent = false;
    const sandbox = new FakeSandbox((m) => {
      if (m.t === "load")
        return {
          ...READY,
          components: [
            {
              name: "marcas:Marca",
              version: 1,
              schema: { type: "object", properties: {}, additionalProperties: false },
            },
          ],
        };
      if (m.t !== "tick") return undefined;
      const commands = sent
        ? []
        : [
            { op: "set", entity: 3, component: "core:Transform", data: { position: [4, 2, 0] } },
            { op: "set", entity: 1, component: "core:Transform", data: { position: [9, 9, 9] } },
            { op: "destroy", entity: 3 },
          ];
      sent = true;
      return { t: "result", tick: m.tick, cpuMs: 0, commands, logs: [], errors: [] };
    });
    const host = new PluginHost({ createSandbox: () => sandbox });
    await host.load([
      {
        manifest: manifest("marcas", { permissions: ["world.write:own"], components: ["marcas:Marca"] }),
        code: "",
      },
    ]);
    const world = testWorld([
      entity(3, { "core:Name": { value: "Marcada" }, "core:Transform": {}, "marcas:Marca": {} }),
    ]);
    const runtime = await bootRuntime(host, world);
    open.push({ host, runtime });
    await run(runtime, host, 3);
    expect(runtime.world.require(3, Transform).position).toEqual([4, 2, 0]);
    expect(runtime.world.require(1, Transform).position).toEqual([0, -0.5, 0]);
    expect(runtime.world.exists(3)).toBe(true);
    expect(rejections(host.plugin("marcas")!)).toHaveLength(2);
  });

  it("sin ninguna capacidad de escritura no se puede crear ni modificar nada", async () => {
    const { info, runtime } = await hostile(
      [],
      [
        { op: "create", ref: -1, components: {} },
        { op: "set", entity: 1, component: "core:Name", data: { value: "x" } },
      ],
    );
    expect(rejections(info())).toEqual([
      "Comando rechazado (create): falta la capacidad world.write:own",
      "Comando rechazado (set): falta la capacidad world.write:own",
    ]);
    expect(runtime.world.require(1, Name).value).toBe("Suelo");
  });

  it("world.write:any solo se concede a Game Modes", async () => {
    const system = await hostile(
      ["world.write:any"],
      [{ op: "set", entity: 1, component: "core:Name", data: { value: "x" } }],
    );
    expect(system.info().permissions.denied[0]?.capability).toBe("world.write:any");
    expect(system.runtime.world.require(1, Name).value).toBe("Suelo");

    const mode = await hostile(
      ["world.write:any"],
      [{ op: "set", entity: 1, component: "core:Name", data: { value: "Suelo de la carrera" } }],
      { kind: "gamemode" },
    );
    expect(mode.runtime.world.require(1, Name).value).toBe("Suelo de la carrera");
  });

  it("valida los datos contra el esquema y el límite de entidades", async () => {
    const { info } = await hostile(
      ["world.write:own"],
      [
        { op: "create", ref: -1, components: { "core:Name": { value: "" } } },
        { op: "create", ref: -2, components: { "x:Inventado": {} } },
        { op: "create", ref: -3, components: {} },
        { op: "create", ref: -4, components: {} },
      ],
      { limits: { maxEntities: 1 } },
    );
    const r = rejections(info());
    expect(r[0]).toMatch(/core:Name no es válido/);
    expect(r[1]).toMatch(/componente desconocido x:Inventado/);
    expect(r[2]).toMatch(/límite de 1 entidades/);
  });

  it("un mensaje mal formado desactiva el plugin", async () => {
    const sandbox = new FakeSandbox((m) =>
      m.t === "load" ? READY : m.t === "tick" ? { t: "result", tick: m.tick, commands: "todo" } : undefined,
    );
    const host = new PluginHost({ createSandbox: () => sandbox });
    await host.load([{ manifest: manifest("raro"), code: "" }]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 2);
    expect(host.plugin("raro")?.status).toBe("disabled");
    expect(sandbox.terminated).toBe(true);
  });
});

describe("capacidades en el SDK (dentro del worker)", () => {
  it("la API lanza CapabilityError si falta la capacidad y el motor no recibe nada", async () => {
    const plugin = source(
      "sin-fisica",
      `{ systems: [{ name: "s", queries: { p: ["core:PlayerControlled"] }, onTick(ctx, { p }) { for (const e of p) ctx.physics.addVelocity(e.id, [0, 20, 0]); } }] }`,
      { permissions: ["world.read"] },
    );
    const host = await nodeHost({ maxErrorTicks: 1000 });
    await host.load([plugin]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    runtime.spawnPlayer();
    await run(runtime, host, 5);
    const info = host.plugin("sin-fisica")!;
    expect(
      info.logs.some((l) => l.message.includes("CapabilityError: Falta la capacidad physics.impulse")),
    ).toBe(true);
    expect(info.stats.rejected).toBe(0);
  });

  it("sin world.read las consultas solo devuelven entidades propias", async () => {
    const plugin = source(
      "ciego",
      `{ systems: [{ name: "s", queries: { t: ["core:Transform"] }, onTick(ctx, { t }) {
          if (ctx.tick === 0) ctx.world.create({ "core:Transform": { position: [0, 50, 0] } });
          ctx.log("veo", t.length, t.every((e) => e.owned));
        } }] }`,
      { permissions: ["world.write:own"] },
    );
    const host = await nodeHost();
    await host.load([plugin]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 4);
    const seen = host.plugin("ciego")!.logs.map((l) => l.message);
    expect(seen[0]).toBe("veo 0 true");
    expect(seen.at(-1)).toBe("veo 1 true");
  });

  it("los ids provisionales se resuelven en el tick siguiente", async () => {
    const plugin = source(
      "creador",
      `(() => { let ref = 0; return { systems: [{ name: "s", queries: {}, onTick(ctx) {
          if (ctx.tick === 0) ref = ctx.world.create({ "core:Name": { value: "nuevo" } });
          else if (ctx.tick === 1) ctx.log("ref", ref, "id", ctx.world.resolve(ref));
        } }] }; })()`,
      { permissions: ["world.write:own"] },
    );
    const host = await nodeHost();
    await host.load([plugin]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 3);
    const message = host.plugin("creador")!.logs.find((l) => l.message.startsWith("ref"))!.message;
    const [, ref, , id] = message.split(" ");
    expect(Number(ref)).toBe(-1);
    expect(runtime.world.require(Number(id), Name).value).toBe("nuevo");
  });
});
