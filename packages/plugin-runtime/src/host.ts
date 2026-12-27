/**
 * Plugin host: starts one sandbox per plugin, registers their components, sends them a snapshot of the
 * world on every tick and applies the batches of commands they return, validated against their
 * capabilities, entity ownership and the schemas. A plugin that hangs, goes over budget or keeps
 * failing is disabled without affecting the rest of the world.
 */
import {
  defineComponent,
  PlayerControlled,
  PlayerInputs,
  SystemOrder,
  type ComponentRegistry,
  type ComponentType,
  type Entity,
  type Runtime,
  type System,
  type World,
} from "@universe/engine";
import type { Capability, MatchResult, PlayerInfo, PluginManifest, UiNode } from "@universe/plugin-sdk";
import { evaluatePermissions, type PermissionDecision } from "./permissions.js";
import {
  checkUiTree,
  guestMessageSchema,
  matchResultSchema,
  uiNodeSchema,
  type Command,
  type EntitySnapshot,
  type GuestLog,
  type HostMessage,
  type ReadyMessage,
  type Rejection,
  type ResultMessage,
} from "./protocol.js";
import { computeIntegrity, type PluginSource } from "./resolve.js";
import { fieldSchemaToZod, parseFieldSchema, type FieldSchema } from "./schema.js";

/** Channel to a sandbox. Implemented by the client's Web Worker and by `worker_threads` in Node. */
export interface SandboxEndpoint {
  post(message: HostMessage): void;
  listen(onMessage: (message: unknown) => void, onError: (error: string) => void): void;
  terminate(): void;
}

export type SandboxFactory = (manifest: PluginManifest) => SandboxEndpoint;

export type PluginStatus = "loading" | "active" | "warning" | "disabled" | "crashed" | "failed";

export interface PluginLogEntry extends GuestLog {
  tick: number;
  count: number;
}

export interface PluginStats {
  ticks: number;
  lastCpuMs: number;
  avgCpuMs: number;
  /** Engine ticks the plugin could not process in time (they are merged into the next one). */
  skipped: number;
  rejected: number;
  errors: number;
}

export interface PluginInfo {
  id: string;
  version: string;
  kind: PluginManifest["kind"];
  status: PluginStatus;
  reason?: string;
  permissions: PermissionDecision;
  components: string[];
  stats: PluginStats;
  logs: PluginLogEntry[];
}

export interface PluginPrefab {
  pluginId: string;
  id: string;
  label: string;
  description?: string;
  components: Record<string, unknown>;
}

/** Match state of the active Game Mode. */
export interface MatchState {
  /** Id of the world's Game Mode, or `null` in free mode. */
  mode: string | null;
  /** `none`: free mode · `running`: in progress · `ended`: finished · `failed`: the Game Mode does not work. */
  status: "none" | "running" | "ended" | "failed";
  result?: MatchResult;
  reason?: string;
}

export interface PluginUi {
  pluginId: string;
  hud: UiNode | null;
  screen: UiNode | null;
}

export interface PluginHostOptions {
  createSandbox: SandboxFactory;
  /** The world's Game Mode and its rules. Only that `gamemode` plugin is loaded. */
  gameMode?: { id: string; rules: Record<string, unknown> };
  /** Accepted capabilities per plugin (by default, all it requests and its kind allows). */
  allowed?: (manifest: PluginManifest) => ReadonlySet<Capability> | undefined;
  /** Maximum time to respond to the load (includes `onLoad`). */
  loadTimeoutMs?: number;
  /** If a tick gets no response within this time, the sandbox is terminated (infinite loop or hang). */
  hangTimeoutMs?: number;
  /** Consecutive ticks (with decay) over budget before warning and before disabling. */
  budget?: { warnAfter?: number; disableAfter?: number };
  /** Consecutive ticks with errors before disabling the plugin. */
  maxErrorTicks?: number;
  maxCommandsPerTick?: number;
  /** Room notices, validated and rate limited. */
  onBroadcast?: (plugin: string, message: string) => void;
  /** Called when the status of any plugin changes (for the UI). */
  onChange?: () => void;
  now?: () => number;
}

interface LoadedComponent {
  type: ComponentType;
  schema: FieldSchema;
}

interface Plugin {
  manifest: PluginManifest;
  permissions: PermissionDecision;
  granted: Set<Capability>;
  endpoint: SandboxEndpoint | null;
  status: PluginStatus;
  reason?: string;
  components: Map<string, LoadedComponent>;
  prefabs: PluginPrefab[];
  systems: ReadyMessage["systems"];
  rules: FieldSchema | null;
  lastBroadcast: number;
  huds: Map<string, UiNode>;
  ui: { hud: UiNode | null; screen: UiNode | null };
  uiEvents: { action: string; player: string }[];
  owned: Set<Entity>;
  refs: Map<number, Entity>;
  inbox: ResultMessage[];
  awaiting: { tick: number; sentAt: number; done: () => void; promise: Promise<void> } | null;
  pendingDt: number;
  created: [number, number][];
  rejected: Rejection[];
  overBudget: number;
  errorTicks: number;
  stats: PluginStats;
  logs: PluginLogEntry[];
  ready: ((message: unknown) => void) | null;
}

const MAX_LOGS = 60;
const MAX_REJECTIONS_REPORTED = 20;
const MAX_IMPULSE = 1e4;

export class PluginHost {
  readonly #plugins = new Map<string, Plugin>();
  readonly #options: Required<Omit<PluginHostOptions, "allowed" | "onChange" | "budget" | "gameMode">> & {
    budget: { warnAfter: number; disableAfter: number };
  };
  readonly #allowed: PluginHostOptions["allowed"];
  readonly #onChange: (() => void) | undefined;
  #runtime: Runtime | null = null;
  #tick = 0;
  readonly #gameMode: PluginHostOptions["gameMode"];
  #match: MatchState;

  constructor(options: PluginHostOptions) {
    this.#options = {
      onBroadcast: options.onBroadcast ?? (() => {}),
      createSandbox: options.createSandbox,
      loadTimeoutMs: options.loadTimeoutMs ?? 3000,
      hangTimeoutMs: options.hangTimeoutMs ?? 1000,
      budget: {
        warnAfter: options.budget?.warnAfter ?? 60,
        disableAfter: options.budget?.disableAfter ?? 300,
      },
      maxErrorTicks: options.maxErrorTicks ?? 30,
      maxCommandsPerTick: options.maxCommandsPerTick ?? 2000,
      now: options.now ?? (() => performance.now()),
    };
    this.#allowed = options.allowed;
    this.#onChange = options.onChange;
    this.#gameMode = options.gameMode;
    this.#match = options.gameMode
      ? { mode: options.gameMode.id, status: "failed", reason: "The Game Mode is not available" }
      : { mode: null, status: "none" };
  }

  // ---------- loading ----------

  /** Loads the plugins in parallel. Those that fail end up as `failed` with the reason; it never throws. */
  async load(sources: readonly PluginSource[]): Promise<void> {
    await Promise.all(sources.map((s) => this.#loadOne(s)));
    this.#changed();
  }

  async #loadOne(source: PluginSource): Promise<void> {
    const manifest = source.manifest;
    const permissions = evaluatePermissions(manifest, this.#allowed?.(manifest));
    const plugin: Plugin = {
      manifest,
      permissions,
      granted: new Set(permissions.granted),
      endpoint: null,
      status: "loading",
      components: new Map(),
      prefabs: [],
      systems: [],
      rules: null,
      lastBroadcast: -Infinity,
      huds: new Map(),
      ui: { hud: null, screen: null },
      uiEvents: [],
      owned: new Set(),
      refs: new Map(),
      inbox: [],
      awaiting: null,
      pendingDt: 0,
      created: [],
      rejected: [],
      overBudget: 0,
      errorTicks: 0,
      stats: { ticks: 0, lastCpuMs: 0, avgCpuMs: 0, skipped: 0, rejected: 0, errors: 0 },
      logs: [],
      ready: null,
    };
    if (this.#plugins.has(manifest.id)) {
      this.#log(plugin, "error", "Duplicate plugin: there is already one with the same id");
      return;
    }
    this.#plugins.set(manifest.id, plugin);
    const isMode = manifest.kind === "gamemode" && manifest.id === this.#gameMode?.id;
    if (manifest.kind === "gamemode" && !isMode)
      return this.#fail(plugin, "failed", "The world does not use this Game Mode");

    if (source.integrity && (await computeIntegrity(source.code)) !== source.integrity)
      return this.#fail(plugin, "failed", "The code does not match its integrity hash");

    let endpoint: SandboxEndpoint;
    try {
      endpoint = this.#options.createSandbox(manifest);
    } catch (err) {
      return this.#fail(plugin, "failed", `Could not create the sandbox: ${(err as Error).message}`);
    }
    plugin.endpoint = endpoint;
    const message = await new Promise<unknown>((resolve) => {
      const timer = setTimeout(() => resolve({ t: "timeout" }), this.#options.loadTimeoutMs);
      plugin.ready = (m) => {
        clearTimeout(timer);
        resolve(m);
      };
      endpoint.listen(
        (m) => this.#onMessage(plugin, m),
        (error) => this.#onSandboxError(plugin, error),
      );
      endpoint.post({
        t: "load",
        manifest,
        granted: [...plugin.granted],
        code: source.code,
        ...(isMode ? { gameMode: { rules: structuredClone(this.#gameMode!.rules) } } : {}),
      });
    });
    plugin.ready = null;
    if (plugin.status !== "loading") return;

    const parsed = guestMessageSchema.safeParse(message);
    if (!parsed.success) {
      const t = (message as { t?: string }).t;
      return this.#fail(
        plugin,
        "failed",
        t === "timeout"
          ? `No response to the load within ${this.#options.loadTimeoutMs} ms (infinite loop in onLoad?)`
          : "Invalid load response",
      );
    }
    if (parsed.data.t === "fatal")
      return this.#fail(plugin, "failed", `Error while loading: ${parsed.data.message}`);
    if (parsed.data.t !== "ready") return this.#fail(plugin, "failed", "Invalid load response");
    try {
      this.#acceptReady(plugin, parsed.data);
    } catch (err) {
      return this.#fail(plugin, "failed", (err as Error).message);
    }
    plugin.status = "active";
    if (isMode) this.#match = { mode: manifest.id, status: "running" };
  }

  #acceptReady(plugin: Plugin, ready: ReadyMessage): void {
    const { manifest } = plugin;
    const declared = new Set(manifest.components);
    const defined = new Set(ready.components.map((c) => c.name));
    for (const name of defined)
      if (!declared.has(name)) throw new Error(`Defines component ${name}, which is not in plugin.json`);
    for (const name of declared)
      if (!defined.has(name))
        throw new Error(`plugin.json declares ${name}, but the code does not define it`);
    for (const c of ready.components) {
      let schema: FieldSchema;
      try {
        schema = parseFieldSchema(c.schema, c.name);
      } catch (err) {
        throw new Error(`Unsupported schema: ${(err as Error).message}`, { cause: err });
      }
      if (schema.type !== "object") throw new Error(`${c.name}: a component must be an object`);
      const type = defineComponent(c.name, fieldSchemaToZod(schema), { version: c.version });
      plugin.components.set(c.name, { type, schema });
    }
    plugin.prefabs = ready.prefabs.map(({ description, ...p }) => ({
      ...p,
      pluginId: manifest.id,
      ...(description ? { description } : {}),
    }));
    plugin.systems = ready.systems;
    if (ready.rules !== undefined) {
      try {
        const rules = parseFieldSchema(ready.rules, "rules");
        if (rules.type === "object") plugin.rules = rules;
      } catch (err) {
        this.#log(
          plugin,
          "warn",
          `Unsupported rules schema (they cannot be edited): ${(err as Error).message}`,
        );
      }
    }
    for (const log of ready.logs) this.#log(plugin, log.level, log.message);
  }

  /** Registers the components of the loaded plugins. Call before creating the `Runtime`. */
  registerComponents(registry: ComponentRegistry): void {
    for (const plugin of this.#plugins.values()) {
      for (const { type } of plugin.components.values()) registry.register(type);
      // A prefab with invalid data is not offered in the editor.
      plugin.prefabs = plugin.prefabs.filter((prefab) => {
        for (const [name, data] of Object.entries(prefab.components)) {
          const type = registry.get(name);
          const ok = type?.schema.safeParse(data).success;
          if (!ok) {
            this.#log(plugin, "warn", `Prefab “${prefab.label}” discarded: ${name} is not valid`);
            return false;
          }
        }
        return true;
      });
    }
  }

  // ---------- queries ----------

  get prefabs(): PluginPrefab[] {
    return [...this.#plugins.values()].filter((p) => this.#isRunning(p)).flatMap((p) => p.prefabs);
  }

  /** Schema of a plugin component (to generate forms in the editor). */
  describeComponent(name: string): { pluginId: string; schema: FieldSchema } | undefined {
    for (const plugin of this.#plugins.values()) {
      const c = plugin.components.get(name);
      if (c) return { pluginId: plugin.manifest.id, schema: c.schema };
    }
    return undefined;
  }

  plugins(): PluginInfo[] {
    return [...this.#plugins.values()].map((p) => ({
      id: p.manifest.id,
      version: p.manifest.version,
      kind: p.manifest.kind,
      status: p.status,
      ...(p.reason ? { reason: p.reason } : {}),
      permissions: p.permissions,
      components: [...p.components.keys()],
      stats: { ...p.stats },
      logs: p.logs.map((l) => ({ ...l })),
    }));
  }

  plugin(id: string): PluginInfo | undefined {
    return this.plugins().find((p) => p.id === id);
  }

  get match(): MatchState {
    return structuredClone(this.#match);
  }

  /** Schema of the active Game Mode's rules (to edit them). */
  describeRules(): FieldSchema | undefined {
    const id = this.#gameMode?.id;
    return (id && this.#plugins.get(id)?.rules) || undefined;
  }

  /** UI declared by the running plugins. */
  ui(player = "local"): PluginUi[] {
    return [...this.#plugins.values()]
      .filter((p) => this.#isRunning(p) && (p.huds.has(player) || p.ui.hud || p.ui.screen))
      .map((p) => ({ pluginId: p.manifest.id, hud: p.huds.get(player) ?? p.ui.hud, screen: p.ui.screen }));
  }

  /** A player pressed a button in a plugin's UI. Only actions the plugin is showing are accepted. */
  uiAction(pluginId: string, action: string, player = "local"): boolean {
    const plugin = this.#plugins.get(pluginId);
    if (!plugin || !this.#isRunning(plugin)) return false;
    const shown = [plugin.huds.get(player) ?? plugin.ui.hud, plugin.ui.screen].some(
      (n) => n && hasAction(n, action),
    );
    if (!shown) return false;
    plugin.uiEvents.push({ action, player });
    return true;
  }

  // ---------- execution ----------

  /** Attaches the host to the engine loop. */
  attach(runtime: Runtime): void {
    if (this.#runtime) throw new Error("The plugin host is already attached to a runtime");
    this.#runtime = runtime;
    const systems: System[] = [
      {
        name: "plugins:watchdog",
        phase: "pre",
        update: () => this.#watchdog(),
      },
      {
        name: "plugins:apply",
        phase: "fixed",
        order: SystemOrder.gameplay - 10,
        update: (world) => this.#applyInbox(world),
      },
      {
        name: "plugins:dispatch",
        phase: "fixed",
        order: SystemOrder.postPhysics + 50,
        update: (world, dt, ctx) => this.#dispatch(world, dt, ctx.tick),
      },
    ];
    for (const s of systems) runtime.scheduler.add(s);
  }

  /** Waits for all plugins to respond to the current tick (or to time out). Useful in tests and on the server. */
  async idle(): Promise<void> {
    const waits = [...this.#plugins.values()].map(async (plugin) => {
      const awaiting = plugin.awaiting;
      if (!awaiting) return;
      const remaining = Math.max(0, this.#options.hangTimeoutMs - (this.#options.now() - awaiting.sentAt));
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        awaiting.promise,
        new Promise<void>((r) => (timer = setTimeout(r, remaining + 5))),
      ]);
      clearTimeout(timer);
      if (plugin.awaiting === awaiting) this.#hang(plugin);
    });
    await Promise.all(waits);
  }

  dispose(): void {
    for (const plugin of this.#plugins.values()) {
      if (plugin.endpoint) {
        const endpoint = plugin.endpoint;
        try {
          endpoint.post({ t: "unload" });
        } catch {
          // The sandbox no longer exists.
        }
        setTimeout(() => endpoint.terminate(), 50);
      }
      plugin.endpoint = null;
      plugin.awaiting?.done();
      plugin.awaiting = null;
    }
    if (this.#runtime) {
      for (const name of ["plugins:watchdog", "plugins:apply", "plugins:dispatch"])
        this.#runtime.scheduler.remove(name);
    }
    this.#runtime = null;
  }

  // ---------- internals ----------

  #isRunning(p: Plugin): boolean {
    return p.status === "active" || p.status === "warning";
  }

  #changed(): void {
    this.#onChange?.();
  }

  #onMessage(plugin: Plugin, message: unknown): void {
    if (plugin.ready) return plugin.ready(message);
    if (!this.#isRunning(plugin)) return;
    const parsed = guestMessageSchema.safeParse(message);
    if (!parsed.success || parsed.data.t !== "result")
      return this.#fail(plugin, "disabled", "Sent an invalid message");
    const result = parsed.data;
    if (!plugin.awaiting || plugin.awaiting.tick !== result.tick)
      return this.#fail(plugin, "disabled", "Responded to a tick it had not been asked for");
    if (result.commands.length > this.#options.maxCommandsPerTick)
      return this.#fail(
        plugin,
        "disabled",
        `More than ${this.#options.maxCommandsPerTick} commands in one tick`,
      );
    plugin.inbox.push(result);
    const awaiting = plugin.awaiting;
    plugin.awaiting = null;
    awaiting.done();
  }

  #onSandboxError(plugin: Plugin, error: string): void {
    if (plugin.ready) return plugin.ready({ t: "fatal", message: error });
    if (this.#isRunning(plugin)) this.#fail(plugin, "crashed", `The sandbox failed: ${error}`);
  }

  #fail(plugin: Plugin, status: "failed" | "disabled" | "crashed", reason: string): void {
    plugin.status = status;
    plugin.reason = reason;
    plugin.ui = { hud: null, screen: null };
    if (plugin.manifest.id === this.#gameMode?.id && this.#match.status !== "ended")
      this.#match = { mode: plugin.manifest.id, status: "failed", reason };
    plugin.endpoint?.terminate();
    plugin.endpoint = null;
    plugin.inbox = [];
    const awaiting = plugin.awaiting;
    plugin.awaiting = null;
    awaiting?.done();
    this.#log(plugin, "error", reason);
    this.#changed();
  }

  #hang(plugin: Plugin): void {
    this.#fail(
      plugin,
      "crashed",
      `No response within ${this.#options.hangTimeoutMs} ms (infinite loop?). The plugin has been stopped.`,
    );
  }

  #watchdog(): void {
    const now = this.#options.now();
    for (const plugin of this.#plugins.values()) {
      if (plugin.awaiting && now - plugin.awaiting.sentAt > this.#options.hangTimeoutMs) this.#hang(plugin);
    }
  }

  #log(plugin: Plugin, level: GuestLog["level"], message: string): void {
    const last = plugin.logs[plugin.logs.length - 1];
    if (last && last.message === message && last.level === level) {
      last.count++;
      last.tick = this.#tick;
      return;
    }
    plugin.logs.push({ level, message, tick: this.#tick, count: 1 });
    if (plugin.logs.length > MAX_LOGS) plugin.logs.shift();
  }

  #dispatch(world: World, dt: number, tick: number): void {
    this.#tick = tick;
    for (const plugin of this.#plugins.values()) {
      if (!this.#isRunning(plugin) || !plugin.endpoint) continue;
      plugin.pendingDt += dt;
      if (plugin.awaiting) {
        plugin.stats.skipped++;
        continue;
      }
      const views: Record<string, Record<string, EntitySnapshot[]>> = {};
      for (const system of plugin.systems) {
        const byQuery: Record<string, EntitySnapshot[]> = {};
        for (const [name, components] of Object.entries(system.queries))
          byQuery[name] = this.#query(world, plugin, components);
        views[system.name] = byQuery;
      }
      const inputs = plugin.granted.has("input.read")
        ? Object.fromEntries(world.getResource(PlayerInputs) ?? new Map())
        : null;
      const players: PlayerInfo[] | null = plugin.granted.has("players.read")
        ? world.query(PlayerControlled).map((entity) => ({
            id: world.require(entity, PlayerControlled).playerId,
            entity,
          }))
        : null;
      let done!: () => void;
      const promise = new Promise<void>((r) => (done = r));
      plugin.awaiting = { tick, sentAt: this.#options.now(), done, promise };
      const message: HostMessage = {
        t: "tick",
        tick,
        dt: plugin.pendingDt,
        fixedDt: this.#runtime?.scheduler.fixedDt ?? 1 / 60,
        views,
        inputs,
        players,
        uiEvents: plugin.uiEvents.splice(0),
        created: plugin.created,
        rejected: plugin.rejected.slice(0, MAX_REJECTIONS_REPORTED),
      };
      plugin.pendingDt = 0;
      plugin.created = [];
      plugin.rejected = [];
      try {
        plugin.endpoint.post(message);
      } catch (err) {
        this.#fail(plugin, "crashed", `Could not send the tick: ${(err as Error).message}`);
      }
    }
  }

  #query(world: World, plugin: Plugin, names: readonly string[]): EntitySnapshot[] {
    const types = names.map((n) => world.registry.get(n));
    if (types.some((t) => !t)) return [];
    const canRead = plugin.granted.has("world.read");
    const out: EntitySnapshot[] = [];
    for (const entity of world.query(...(types as ComponentType[]))) {
      const owned = plugin.owned.has(entity);
      if (!canRead && !owned) continue;
      const c: Record<string, unknown> = {};
      for (const type of types as ComponentType[]) c[type.name] = world.get(entity, type);
      out.push({ id: entity, owned, c });
    }
    return out;
  }

  #applyInbox(world: World): void {
    for (const plugin of this.#plugins.values()) {
      if (!plugin.inbox.length) continue;
      const results = plugin.inbox;
      plugin.inbox = [];
      for (const result of results) this.#applyResult(world, plugin, result);
    }
  }

  #applyResult(world: World, plugin: Plugin, result: ResultMessage): void {
    const stats = plugin.stats;
    stats.ticks++;
    stats.lastCpuMs = result.cpuMs;
    stats.avgCpuMs = stats.avgCpuMs + (result.cpuMs - stats.avgCpuMs) * 0.05;
    for (const log of result.logs) this.#log(plugin, log.level, log.message);

    for (const command of result.commands) {
      const reason = this.#apply(world, plugin, command);
      if (reason) {
        stats.rejected++;
        const entity = "entity" in command ? command.entity : undefined;
        plugin.rejected.push({ op: command.op, ...(entity !== undefined ? { entity } : {}), reason });
        this.#log(plugin, "warn", `Command rejected (${command.op}): ${reason}`);
      }
    }

    if (result.ui) this.#applyUi(plugin, result.ui);
    if (plugin.huds.size || result.ui?.huds) {
      const ids = new Set(
        world.query(PlayerControlled).map((e) => world.require(e, PlayerControlled).playerId),
      );
      for (const id of plugin.huds.keys()) if (!ids.has(id)) plugin.huds.delete(id);
      for (const [id, hud] of result.ui?.huds ?? []) if (ids.has(id)) this.#applyUi(plugin, { hud }, id);
    }
    if (result.victory !== undefined) this.#applyVictory(plugin, result.victory);

    if (result.errors.length) {
      stats.errors += result.errors.length;
      plugin.errorTicks++;
      for (const e of result.errors) this.#log(plugin, "error", e);
      if (plugin.errorTicks >= this.#options.maxErrorTicks)
        return this.#fail(plugin, "disabled", `Disabled: errors in ${plugin.errorTicks} consecutive ticks`);
    } else plugin.errorTicks = 0;

    const budget = plugin.manifest.limits.tickBudgetMs;
    plugin.overBudget = result.cpuMs > budget ? plugin.overBudget + 1 : Math.max(0, plugin.overBudget - 1);
    const { warnAfter, disableAfter } = this.#options.budget;
    if (plugin.overBudget >= disableAfter)
      return this.#fail(
        plugin,
        "disabled",
        `Disabled: continuously exceeds its budget of ${budget} ms per tick`,
      );
    if (plugin.overBudget >= warnAfter && plugin.status === "active") {
      plugin.status = "warning";
      plugin.reason = `Exceeds its budget of ${budget} ms per tick (last: ${result.cpuMs.toFixed(1)} ms)`;
      this.#log(plugin, "warn", plugin.reason);
      this.#changed();
    } else if (plugin.status === "warning" && plugin.overBudget === 0) {
      plugin.status = "active";
      delete plugin.reason;
      this.#changed();
    }
  }

  #applyUi(plugin: Plugin, ui: { hud?: unknown; screen?: unknown }, player?: string): void {
    const slots = [
      ["hud", "ui.hud"],
      ["screen", "ui.panel"],
    ] as const;
    for (const [slot, capability] of slots) {
      if (!(slot in ui)) continue;
      const reject = (reason: string) => {
        plugin.stats.rejected++;
        this.#log(plugin, "warn", `UI rejected (${slot}): ${reason}`);
      };
      if (!plugin.granted.has(capability)) {
        reject(`missing capability ${capability}`);
        continue;
      }
      const value = ui[slot];
      if (value === null || value === undefined) {
        if (player) plugin.huds.delete(player);
        else plugin.ui[slot] = null;
        continue;
      }
      const parsed = uiNodeSchema.safeParse(value);
      if (!parsed.success) {
        reject(
          `${parsed.error.issues[0]?.path.join(".") ?? ""} ${parsed.error.issues[0]?.message ?? ""}`.trim(),
        );
        continue;
      }
      const tooBig = checkUiTree(parsed.data);
      if (tooBig) {
        reject(tooBig);
        continue;
      }
      if (player) plugin.huds.set(player, parsed.data);
      else plugin.ui[slot] = parsed.data;
    }
    this.#changed();
  }

  #applyVictory(plugin: Plugin, victory: unknown): void {
    if (plugin.manifest.id !== this.#gameMode?.id || this.#match.status !== "running") {
      plugin.stats.rejected++;
      this.#log(plugin, "warn", "Match result ignored: only the active Game Mode decides it");
      return;
    }
    const parsed = matchResultSchema.safeParse(victory);
    if (!parsed.success) {
      plugin.stats.rejected++;
      this.#log(plugin, "warn", "Invalid match result");
      return;
    }
    const result: MatchResult = {
      winners: parsed.data.winners,
      reason: parsed.data.reason,
      ...(parsed.data.time !== undefined ? { time: parsed.data.time } : {}),
      ...(parsed.data.details ? { details: parsed.data.details } : {}),
    };
    this.#match = { mode: plugin.manifest.id, status: "ended", result };
    this.#log(plugin, "info", `Match ended: ${result.reason}`);
    this.#changed();
  }

  /** Applies a command. Returns the reason for the rejection, or `null` if it was applied. */
  #apply(world: World, plugin: Plugin, command: Command): string | null {
    const has = (c: Capability) => plugin.granted.has(c);
    const resolve = (e: number): Entity | undefined => (e < 0 ? plugin.refs.get(e) : e);
    // "Own" entities: those the plugin created or that carry one of its components (whoever added it
    // to the entity authorized the plugin to control it). Destroying is only allowed on created ones.
    const tagged = (e: Entity) =>
      world.exists(e) && world.componentsOf(e).some((c) => plugin.components.has(c.name));
    const canWrite = (e: Entity, destroy = false) =>
      has("world.write:any")
        ? world.exists(e)
        : has("world.write:own") && (plugin.owned.has(e) || (!destroy && tagged(e)));
    const writeDenied = (e: Entity) =>
      has("world.write:own") || has("world.write:any")
        ? world.exists(e)
          ? "the entity does not belong to the plugin or carry its components (world.write:own only)"
          : "the entity does not exist"
        : "missing capability world.write:own";

    try {
      switch (command.op) {
        case "broadcast": {
          if (!has("net.broadcast")) return "missing capability net.broadcast";
          if ((this.#tick - plugin.lastBroadcast) * (this.#runtime?.scheduler.fixedDt ?? 1 / 60) < 1)
            return "only one notice per second is allowed";
          plugin.lastBroadcast = this.#tick;
          this.#options.onBroadcast(plugin.manifest.id, command.message);
          return null;
        }
        case "create": {
          if (!has("world.write:own") && !has("world.write:any")) return "missing capability world.write:own";
          if (plugin.refs.has(command.ref)) return "duplicate provisional id";
          if (plugin.owned.size >= plugin.manifest.limits.maxEntities)
            return `limit of ${plugin.manifest.limits.maxEntities} entities reached`;
          const entries = Object.entries(command.components).map(([name, data]) => ({
            type: world.registry.get(name),
            name,
            data,
          }));
          const unknown = entries.find((e) => !e.type);
          if (unknown) return `unknown component ${unknown.name}`;
          for (const e of entries) {
            const check = e.type!.schema.safeParse(e.data);
            if (!check.success) return `${e.name} is not valid: ${check.error.issues[0]?.message ?? ""}`;
          }
          // Plugin entities are transient: they are not saved with the world (storage.world will come later).
          const entity = world.create({ transient: true });
          for (const e of entries) world.add(entity, e.type!, e.data as never);
          plugin.owned.add(entity);
          plugin.refs.set(command.ref, entity);
          plugin.created.push([command.ref, entity]);
          return null;
        }
        case "set":
        case "remove":
        case "destroy": {
          const entity = resolve(command.entity);
          if (entity === undefined) return "unknown provisional id";
          if (!canWrite(entity, command.op === "destroy")) return writeDenied(entity);
          if (command.op === "destroy") {
            world.destroy(entity);
            plugin.owned.delete(entity);
            return null;
          }
          const type = world.registry.get(command.component);
          if (!type) return `unknown component ${command.component}`;
          if (command.op === "remove") world.remove(entity, type);
          else {
            const check = type.schema.safeParse(command.data);
            if (!check.success)
              return `${command.component} is not valid: ${check.error.issues[0]?.message ?? ""}`;
            world.add(entity, type, command.data as never);
          }
          return null;
        }
        case "addVelocity":
        case "impulse": {
          if (!has("physics.impulse")) return "missing capability physics.impulse";
          const entity = resolve(command.entity);
          if (entity === undefined || !world.exists(entity)) return "the entity does not exist";
          if (!command.v.every((n) => Number.isFinite(n) && Math.abs(n) <= MAX_IMPULSE))
            return "vector out of range";
          const runtime = this.#runtime;
          if (!runtime) return "no engine";
          const ok =
            command.op === "addVelocity"
              ? runtime.addVelocity(entity, command.v)
              : runtime.applyImpulse(entity, command.v);
          return ok ? null : "the entity is not a character or a dynamic body";
        }
      }
    } catch (err) {
      return (err as Error).message;
    }
  }
}

function hasAction(node: UiNode, action: string): boolean {
  if (node.type === "button") return node.action === action;
  if (node.type === "stack") return node.children.some((c) => hasAction(c, action));
  return false;
}

/** Adapter for any object with the Worker interface (the browser's Web Worker). */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
  addEventListener(type: "messageerror", listener: () => void): void;
}

export function workerSandbox(worker: WorkerLike): SandboxEndpoint {
  return {
    post: (message) => worker.postMessage(message),
    listen(onMessage, onError) {
      worker.addEventListener("message", (event) => onMessage(event.data));
      worker.addEventListener("error", (event) => onError(event.message ?? "unknown error"));
      worker.addEventListener("messageerror", () => onError("message could not be deserialized"));
    },
    terminate: () => worker.terminate(),
  };
}
