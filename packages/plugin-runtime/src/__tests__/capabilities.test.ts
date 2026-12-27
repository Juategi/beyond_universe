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

/** Host with a single hostile plugin that, on the first tick, sends `commands` bypassing the SDK. */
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
    ...(extra.kind === "gamemode" ? { gameMode: { id: "hostile", rules: {} } } : {}),
  });
  await host.load([{ manifest: manifest("hostile", { permissions, ...extra }), code: "" }]);
  const runtime = await bootRuntime(host, testWorld());
  open.push({ host, runtime });
  const player = runtime.spawnPlayer();
  await run(runtime, host, 3);
  return { host, runtime, player, sandbox, info: () => host.plugin("hostile")! };
}

const rejections = (info: ReturnType<PluginHost["plugins"]>[number]) =>
  info.logs.filter((l) => l.message.startsWith("Command rejected")).map((l) => l.message);

describe("denied capabilities (validation in the host)", () => {
  it("only broadcasts authorized notices and rate limits each plugin", async () => {
    const messages: string[] = [];
    const host = await nodeHost({ onBroadcast: (id, text) => messages.push(id + " " + text) });
    const code = '{systems:[{name:"notices",queries:{},onTick(ctx){ctx.net.broadcast("Start")}}]}';
    await host.load([source("notices", code, { permissions: ["net.broadcast"] })]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 5);
    expect(messages).toEqual(["notices Start"]);
    expect(host.plugin("notices")!.stats.rejected).toBeGreaterThan(0);
    const { info } = await hostile([], [{ op: "broadcast", message: "No permission" }]);
    expect(rejections(info())).toContain("Command rejected (broadcast): missing capability net.broadcast");
  });
  it("without physics.impulse nobody can be launched, even if the command is sent by hand", async () => {
    const { info, runtime, player, host } = await hostile(
      ["world.read"],
      [{ op: "addVelocity", entity: 3, v: [0, 30, 0] }],
    );
    expect(rejections(info())).toEqual([
      "Command rejected (addVelocity): missing capability physics.impulse",
    ]);
    let peak = 0;
    await run(runtime, host, 60, () => {
      peak = Math.max(peak, runtime.world.require(player, Transform).position[1]);
    });
    expect(peak).toBeLessThan(1.5);
  });

  it("world.write:own allows creating and modifying its own entities, but not the world's", async () => {
    const { info, runtime } = await hostile(
      ["world.write:own"],
      [
        { op: "create", ref: -1, components: { "core:Name": { value: "mine" } } },
        { op: "set", entity: -1, component: "core:Name", data: { value: "still mine" } },
        { op: "set", entity: 1, component: "core:Name", data: { value: "stolen ground" } },
        { op: "destroy", entity: 2 },
        { op: "remove", entity: 1, component: "core:PhysicsBody" },
      ],
    );
    const names = runtime.world.query(Name).map((e) => runtime.world.require(e, Name).value);
    expect(names).toContain("still mine");
    expect(names).toContain("Ground");
    expect(names).not.toContain("stolen ground");
    expect(runtime.world.exists(2)).toBe(true);
    expect(rejections(info())).toHaveLength(3);
    expect(rejections(info())[0]).toMatch(/does not belong to the plugin/);
    // A plugin's entities are not saved with the world.
    expect(runtime.save().entities.map((e) => e.id)).toEqual([1, 2]);
  });

  it("world.write:own also allows modifying entities that carry one of the plugin's components", async () => {
    let sent = false;
    const sandbox = new FakeSandbox((m) => {
      if (m.t === "load")
        return {
          ...READY,
          components: [
            {
              name: "marks:Mark",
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
        manifest: manifest("marks", { permissions: ["world.write:own"], components: ["marks:Mark"] }),
        code: "",
      },
    ]);
    const world = testWorld([
      entity(3, { "core:Name": { value: "Marked" }, "core:Transform": {}, "marks:Mark": {} }),
    ]);
    const runtime = await bootRuntime(host, world);
    open.push({ host, runtime });
    await run(runtime, host, 3);
    expect(runtime.world.require(3, Transform).position).toEqual([4, 2, 0]);
    expect(runtime.world.require(1, Transform).position).toEqual([0, -0.5, 0]);
    expect(runtime.world.exists(3)).toBe(true);
    expect(rejections(host.plugin("marks")!)).toHaveLength(2);
  });

  it("without any write capability nothing can be created or modified", async () => {
    const { info, runtime } = await hostile(
      [],
      [
        { op: "create", ref: -1, components: {} },
        { op: "set", entity: 1, component: "core:Name", data: { value: "x" } },
      ],
    );
    expect(rejections(info())).toEqual([
      "Command rejected (create): missing capability world.write:own",
      "Command rejected (set): missing capability world.write:own",
    ]);
    expect(runtime.world.require(1, Name).value).toBe("Ground");
  });

  it("world.write:any is only granted to Game Modes", async () => {
    const system = await hostile(
      ["world.write:any"],
      [{ op: "set", entity: 1, component: "core:Name", data: { value: "x" } }],
    );
    expect(system.info().permissions.denied[0]?.capability).toBe("world.write:any");
    expect(system.runtime.world.require(1, Name).value).toBe("Ground");

    const mode = await hostile(
      ["world.write:any"],
      [{ op: "set", entity: 1, component: "core:Name", data: { value: "Race ground" } }],
      { kind: "gamemode" },
    );
    expect(mode.runtime.world.require(1, Name).value).toBe("Race ground");
  });

  it("validates the data against the schema and the entity limit", async () => {
    const { info } = await hostile(
      ["world.write:own"],
      [
        { op: "create", ref: -1, components: { "core:Name": { value: "" } } },
        { op: "create", ref: -2, components: { "x:Invented": {} } },
        { op: "create", ref: -3, components: {} },
        { op: "create", ref: -4, components: {} },
      ],
      { limits: { maxEntities: 1 } },
    );
    const r = rejections(info());
    expect(r[0]).toMatch(/core:Name is not valid/);
    expect(r[1]).toMatch(/unknown component x:Invented/);
    expect(r[2]).toMatch(/limit of 1 entities/);
  });

  it("a malformed message disables the plugin", async () => {
    const sandbox = new FakeSandbox((m) =>
      m.t === "load"
        ? READY
        : m.t === "tick"
          ? { t: "result", tick: m.tick, commands: "everything" }
          : undefined,
    );
    const host = new PluginHost({ createSandbox: () => sandbox });
    await host.load([{ manifest: manifest("odd"), code: "" }]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 2);
    expect(host.plugin("odd")?.status).toBe("disabled");
    expect(sandbox.terminated).toBe(true);
  });
});

describe("capabilities in the SDK (inside the worker)", () => {
  it("the API throws CapabilityError if the capability is missing and the engine receives nothing", async () => {
    const plugin = source(
      "no-physics",
      `{ systems: [{ name: "s", queries: { p: ["core:PlayerControlled"] }, onTick(ctx, { p }) { for (const e of p) ctx.physics.addVelocity(e.id, [0, 20, 0]); } }] }`,
      { permissions: ["world.read"] },
    );
    const host = await nodeHost({ maxErrorTicks: 1000 });
    await host.load([plugin]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    runtime.spawnPlayer();
    await run(runtime, host, 5);
    const info = host.plugin("no-physics")!;
    expect(
      info.logs.some((l) => l.message.includes("CapabilityError: Missing capability physics.impulse")),
    ).toBe(true);
    expect(info.stats.rejected).toBe(0);
  });

  it("without world.read queries only return the plugin's own entities", async () => {
    const plugin = source(
      "blind",
      `{ systems: [{ name: "s", queries: { t: ["core:Transform"] }, onTick(ctx, { t }) {
          if (ctx.tick === 0) ctx.world.create({ "core:Transform": { position: [0, 50, 0] } });
          ctx.log("see", t.length, t.every((e) => e.owned));
        } }] }`,
      { permissions: ["world.write:own"] },
    );
    const host = await nodeHost();
    await host.load([plugin]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 4);
    const seen = host.plugin("blind")!.logs.map((l) => l.message);
    expect(seen[0]).toBe("see 0 true");
    expect(seen.at(-1)).toBe("see 1 true");
  });

  it("provisional ids are resolved on the next tick", async () => {
    const plugin = source(
      "creator",
      `(() => { let ref = 0; return { systems: [{ name: "s", queries: {}, onTick(ctx) {
          if (ctx.tick === 0) ref = ctx.world.create({ "core:Name": { value: "new" } });
          else if (ctx.tick === 1) ctx.log("ref", ref, "id", ctx.world.resolve(ref));
        } }] }; })()`,
      { permissions: ["world.write:own"] },
    );
    const host = await nodeHost();
    await host.load([plugin]);
    const runtime = await bootRuntime(host, testWorld());
    open.push({ host, runtime });
    await run(runtime, host, 3);
    const message = host.plugin("creator")!.logs.find((l) => l.message.startsWith("ref"))!.message;
    const [, ref, , id] = message.split(" ");
    expect(Number(ref)).toBe(-1);
    expect(runtime.world.require(Number(id), Name).value).toBe("new");
  });
});
