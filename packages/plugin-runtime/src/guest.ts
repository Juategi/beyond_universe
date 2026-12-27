/**
 * Sandbox side: runs inside a Web Worker (client) or a worker_threads worker (Node, tests).
 * It receives the plugin's code, evaluates it with a `require` that only resolves the SDK and Zod, and
 * answers each tick with a batch of commands. It imports nothing from the engine or Babylon.
 */
import * as sdk from "@universe/plugin-sdk";
import type {
  Capability,
  EntityId,
  EntityView,
  GameModeDefinition,
  MatchResult,
  PlayerInfo,
  PluginContext,
  PluginManifest,
  PlayerInputView,
  UiNode,
  Vec3,
} from "@universe/plugin-sdk";
import * as zod from "zod";
import type { Command, EntitySnapshot, GuestLog, GuestMessage, HostMessage } from "./protocol.js";

export interface GuestPort {
  post(message: GuestMessage): void;
  onMessage(handler: (message: HostMessage) => void): void;
}

/** Environment APIs a plugin must never have: network, storage, other workers. */
const FORBIDDEN_GLOBALS = [
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "WebSocketStream",
  "WebTransport",
  "EventSource",
  "importScripts",
  "indexedDB",
  "caches",
  "BroadcastChannel",
  "Worker",
  "SharedWorker",
  "RTCPeerConnection",
];

/**
 * Removes the forbidden APIs from the global scope. This is an extra defense: the real barrier is the
 * worker itself (no DOM, no access to the engine) and the host validating every command.
 */
export function lockdown(
  scope: Record<string, unknown> = globalThis as unknown as Record<string, unknown>,
): void {
  for (const name of FORBIDDEN_GLOBALS) {
    try {
      Object.defineProperty(scope, name, { value: undefined, configurable: false, writable: false });
    } catch {
      try {
        delete scope[name];
      } catch {
        // If the environment does not allow removing it, it stays; the host still validates everything.
      }
    }
  }
}

const MAX_LOGS_PER_TICK = 20;
const MAX_MESSAGE = 500;

function format(values: unknown[]): string {
  const text = values
    .map((v) => {
      if (typeof v === "string") return v;
      try {
        return JSON.stringify(v);
      } catch {
        return String(v);
      }
    })
    .join(" ");
  return text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE)}…` : text;
}

function describeError(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : `Error: ${String(err)}`;
  return text.slice(0, MAX_MESSAGE);
}

class View implements EntityView {
  constructor(
    readonly id: EntityId,
    readonly owned: boolean,
    private readonly data: Record<string, unknown>,
  ) {}
  get<T = unknown>(component: string): T | undefined {
    return this.data[component] as T | undefined;
  }
  has(component: string): boolean {
    return component in this.data;
  }
}

const MODULES: Record<string, unknown> = { "@universe/plugin-sdk": sdk, zod };

function evaluate(code: string, id: string): GameModeDefinition {
  const module: { exports: Record<string, unknown> } = { exports: {} };
  const require = (name: string) => {
    if (name in MODULES) return MODULES[name];
    throw new Error(`Module not allowed in a plugin: “${name}”. Only @universe/plugin-sdk.`);
  };
  const run = new Function(
    "module",
    "exports",
    "require",
    `"use strict";\n${code}\n//# sourceURL=plugin:${id}`,
  );
  run(module, module.exports, require);
  const def = (module.exports.default ?? module.exports) as GameModeDefinition;
  if (typeof def !== "object" || def === null) throw new Error("The plugin does not export a definition");
  return def;
}

/** Starts the sandbox side. Call once per worker. */
export function startGuest(port: GuestPort): void {
  const now = performance.now.bind(performance);
  let manifest: PluginManifest | null = null;
  let def: GameModeDefinition | null = null;
  let granted = new Set<Capability>();
  let commands: Command[] = [];
  let logs: GuestLog[] = [];
  let droppedLogs = 0;
  let nextRef = -1;
  let tick = 0;
  let time = 0;
  let inputs: Record<string, PlayerInputView> | null = null;
  let worldOpen = false;
  let fixedDt = 1 / 60;
  let players: PlayerInfo[] = [];
  const knownPlayers = new Map<string, PlayerInfo>();
  /** Active Game Mode: rules already validated and match state. */
  let mode: { rules: unknown; started: boolean; ended: boolean } | null = null;
  const huds = new Map<string, UiNode | null>();
  const pendingUi: { hud?: UiNode | null; screen?: UiNode | null } = {};
  const sentUi = { hud: "null", screen: "null" };
  const created = new Map<number, number>();

  const push = (level: GuestLog["level"], values: unknown[]) => {
    if (logs.length >= MAX_LOGS_PER_TICK) {
      droppedLogs++;
      return;
    }
    logs.push({ level, message: format(values) });
  };
  const need = (...caps: Capability[]) => {
    if (!caps.some((c) => granted.has(c))) throw new sdk.CapabilityError(caps.length === 1 ? caps[0]! : caps);
  };
  const needWorld = () => {
    if (!worldOpen) throw new Error("The world is not available in onLoad/onUnload: write from a system");
    need("world.write:own", "world.write:any");
  };
  const vec = (v: Vec3): Vec3 => [Number(v[0]), Number(v[1]), Number(v[2])];

  const ctx: PluginContext = {
    get pluginId() {
      return manifest?.id ?? "";
    },
    get permissions() {
      return granted;
    },
    get tick() {
      return tick;
    },
    get time() {
      return time;
    },
    get fixedDt() {
      return fixedDt;
    },
    log: (...values) => push("info", values),
    warn: (...values) => push("warn", values),
    world: {
      create(components) {
        needWorld();
        const ref = nextRef--;
        commands.push({ op: "create", ref, components: structuredClone(components) });
        return ref;
      },
      set(entity, component, data) {
        needWorld();
        commands.push({ op: "set", entity, component, data: structuredClone(data) });
      },
      remove(entity, component) {
        needWorld();
        commands.push({ op: "remove", entity, component });
      },
      destroy(entity) {
        needWorld();
        commands.push({ op: "destroy", entity });
      },
      resolve(entity) {
        return entity > 0 ? entity : created.get(entity);
      },
    },
    physics: {
      addVelocity(entity, deltaV) {
        need("physics.impulse");
        commands.push({ op: "addVelocity", entity, v: vec(deltaV) });
      },
      impulse(entity, impulse) {
        need("physics.impulse");
        commands.push({ op: "impulse", entity, v: vec(impulse) });
      },
    },
    input: {
      get(playerId) {
        need("input.read");
        return inputs?.[playerId];
      },
    },
    players: {
      list() {
        need("players.read");
        return players.map((p) => ({ ...p }));
      },
    },
    net: {
      broadcast(message) {
        need("net.broadcast");
        commands.push({ op: "broadcast", message });
      },
    },
    ui: {
      setHud(node, player) {
        need("ui.hud");
        if (player !== undefined) {
          huds.set(player, structuredClone(node));
          return;
        }
        pendingUi.hud = node === null ? null : structuredClone(node);
      },
      setScreen(node) {
        need("ui.panel");
        pendingUi.screen = node === null ? null : structuredClone(node);
      },
    },
  };

  /** Runs a plugin hook; an error is recorded and does not stop the rest of the tick. */
  const hook = (name: string, errors: string[], fn: () => void) => {
    try {
      fn();
    } catch (err) {
      if (errors.length < 16) errors.push(`${name}: ${describeError(err)}`);
    }
  };

  const takeUi = () => {
    const out: { hud?: UiNode | null; screen?: UiNode | null; huds?: [string, UiNode | null][] } = {};
    if (huds.size) {
      out.huds = [...huds];
      huds.clear();
    }
    for (const slot of ["hud", "screen"] as const) {
      if (!(slot in pendingUi)) continue;
      const value = pendingUi[slot] ?? null;
      delete pendingUi[slot];
      const json = JSON.stringify(value);
      if (json !== sentUi[slot]) {
        sentUi[slot] = json;
        out[slot] = value;
      }
    }
    return Object.keys(out).length ? out : undefined;
  };

  const takeLogs = () => {
    if (droppedLogs) logs.push({ level: "warn", message: `${droppedLogs} log messages discarded` });
    const out = logs;
    logs = [];
    droppedLogs = 0;
    return out;
  };

  const load = (message: Extract<HostMessage, { t: "load" }>) => {
    manifest = message.manifest;
    granted = new Set(message.granted);
    lockdown();
    try {
      def = evaluate(message.code, manifest.id);
      const components = Object.entries(def.components ?? {}).map(([key, comp]) => {
        if (comp?.kind !== "universe.component")
          throw new Error(`Component “${key}” must be declared with component(...)`);
        return {
          name: `${manifest!.id}:${key}`,
          version: comp.version,
          schema: zod.toJSONSchema(comp.schema, { io: "input", unrepresentable: "throw" }),
        };
      });
      const prefabs = Object.entries(def.prefabs ?? {}).map(([id, p]) => ({
        id,
        label: p.label,
        ...(p.description ? { description: p.description } : {}),
        components: structuredClone(p.components),
      }));
      const systems = (def.systems ?? []).map((s) => ({
        name: s.name,
        queries: structuredClone(s.queries) as Record<string, string[]>,
      }));
      const rulesSchema =
        manifest.kind === "gamemode" && def.rules
          ? zod.toJSONSchema(def.rules, { io: "input", unrepresentable: "throw" })
          : undefined;
      if (message.gameMode) {
        const parsed = def.rules
          ? def.rules.safeParse(message.gameMode.rules)
          : { success: true as const, data: {} };
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          throw new Error(`Invalid rules: ${issue?.path.join(".") || "(root)"}: ${issue?.message ?? ""}`);
        }
        mode = { rules: parsed.data, started: false, ended: false };
      }
      def.onLoad?.(ctx);
      port.post({
        t: "ready",
        components,
        prefabs,
        systems,
        ...(rulesSchema ? { rules: rulesSchema } : {}),
        logs: takeLogs(),
      });
    } catch (err) {
      port.post({ t: "fatal", message: describeError(err) });
    }
  };

  const runTick = (message: Extract<HostMessage, { t: "tick" }>) => {
    tick = message.tick;
    time += message.dt;
    fixedDt = message.fixedDt;
    inputs = message.inputs;
    players = message.players ?? [];
    for (const [ref, id] of message.created) created.set(ref, id);
    for (const r of message.rejected) push("warn", [`Command rejected (${r.op}): ${r.reason}`]);
    commands = [];
    const errors: string[] = [];
    const start = now();
    worldOpen = true;
    let victory: MatchResult | undefined;
    const d = def;
    if (d) {
      for (const event of message.uiEvents)
        hook("onUiAction", errors, () => d.onUiAction?.(ctx, event.action, event.player));
      if (mode && !mode.started) {
        mode.started = true;
        const rules = mode.rules;
        hook("onStart", errors, () => d.onStart?.(ctx, rules as never));
      }
      if (message.players) {
        const present = new Set(players.map((p) => p.id));
        for (const p of players)
          if (!knownPlayers.has(p.id)) {
            knownPlayers.set(p.id, p);
            hook("onPlayerJoin", errors, () => d.onPlayerJoin?.(ctx, { ...p }));
          }
        for (const [id, p] of [...knownPlayers])
          if (!present.has(id)) {
            knownPlayers.delete(id);
            hook("onPlayerLeave", errors, () => d.onPlayerLeave?.(ctx, { ...p }));
          }
      }
    }
    for (const system of def?.systems ?? []) {
      const snapshot = message.views[system.name] ?? {};
      const results: Record<string, EntityView[]> = {};
      for (const name of Object.keys(system.queries)) {
        results[name] = (snapshot[name] ?? []).map((e: EntitySnapshot) => new View(e.id, e.owned, e.c));
      }
      try {
        system.onTick(ctx, results, message.dt);
      } catch (err) {
        if (errors.length < 16) errors.push(`${system.name}: ${describeError(err)}`);
      }
    }
    if (d && mode?.started && !mode.ended && d.checkVictory) {
      const m = mode;
      hook("checkVictory", errors, () => {
        const result = d.checkVictory!(ctx);
        if (!result) return;
        m.ended = true;
        victory = structuredClone(result);
        hook("onEnd", errors, () => d.onEnd?.(ctx, result));
      });
    }
    worldOpen = false;
    const cpuMs = Math.max(0, now() - start);
    const ui = takeUi();
    port.post({
      t: "result",
      tick: message.tick,
      cpuMs,
      commands,
      logs: takeLogs(),
      errors,
      ...(ui ? { ui } : {}),
      ...(victory ? { victory } : {}),
    });
  };

  port.onMessage((message) => {
    if (message.t === "load") load(message);
    else if (message.t === "tick") runTick(message);
    else if (message.t === "unload") {
      try {
        def?.onUnload?.(ctx);
      } catch {
        // Ignored: the plugin is going to be unloaded anyway.
      }
    }
  });
}
