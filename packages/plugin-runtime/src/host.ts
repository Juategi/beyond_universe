/**
 * Host de plugins: arranca un sandbox por plugin, registra sus componentes, les envía una instantánea
 * del mundo en cada tick y aplica los lotes de comandos que devuelven, validados contra sus capacidades,
 * la propiedad de las entidades y los esquemas. Un plugin que se cuelga, se pasa de presupuesto o
 * falla de forma continuada se desactiva sin afectar al resto del mundo.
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

/** Canal con un sandbox. Lo implementan el Web Worker del cliente y `worker_threads` en Node. */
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
  /** Ticks del motor que el plugin no pudo procesar a tiempo (se agrupan en el siguiente). */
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

/** Estado de la partida del Game Mode activo. */
export interface MatchState {
  /** Id del Game Mode del mundo, o `null` en modo libre. */
  mode: string | null;
  /** `none`: modo libre · `running`: en juego · `ended`: terminada · `failed`: el Game Mode no funciona. */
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
  /** Game Mode del mundo y sus reglas. Solo se carga ese plugin de tipo `gamemode`. */
  gameMode?: { id: string; rules: Record<string, unknown> };
  /** Capacidades aceptadas por plugin (por defecto, todas las que pide y su tipo permite). */
  allowed?: (manifest: PluginManifest) => ReadonlySet<Capability> | undefined;
  /** Tiempo máximo para responder a la carga (incluye `onLoad`). */
  loadTimeoutMs?: number;
  /** Si un tick no responde en este tiempo, el sandbox se termina (bucle infinito o bloqueo). */
  hangTimeoutMs?: number;
  /** Ticks seguidos (con decaimiento) por encima del presupuesto antes de avisar y de desactivar. */
  budget?: { warnAfter?: number; disableAfter?: number };
  /** Ticks seguidos con errores antes de desactivar el plugin. */
  maxErrorTicks?: number;
  maxCommandsPerTick?: number;
  /** Avisos de sala validados y con frecuencia limitada. */
  onBroadcast?: (plugin: string, message: string) => void;
  /** Se llama cuando cambia el estado de algún plugin (para la UI). */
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
      ? { mode: options.gameMode.id, status: "failed", reason: "El Game Mode no está disponible" }
      : { mode: null, status: "none" };
  }

  // ---------- carga ----------

  /** Carga los plugins en paralelo. Los que fallan quedan como `failed` con el motivo; nunca lanza. */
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
      this.#log(plugin, "error", "Plugin duplicado: ya hay otro con el mismo id");
      return;
    }
    this.#plugins.set(manifest.id, plugin);
    const isMode = manifest.kind === "gamemode" && manifest.id === this.#gameMode?.id;
    if (manifest.kind === "gamemode" && !isMode)
      return this.#fail(plugin, "failed", "El mundo no usa este Game Mode");

    if (source.integrity && (await computeIntegrity(source.code)) !== source.integrity)
      return this.#fail(plugin, "failed", "El código no coincide con su huella de integridad");

    let endpoint: SandboxEndpoint;
    try {
      endpoint = this.#options.createSandbox(manifest);
    } catch (err) {
      return this.#fail(plugin, "failed", `No se pudo crear el sandbox: ${(err as Error).message}`);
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
          ? `No respondió al cargar en ${this.#options.loadTimeoutMs} ms (¿bucle infinito en onLoad?)`
          : "Respuesta de carga no válida",
      );
    }
    if (parsed.data.t === "fatal")
      return this.#fail(plugin, "failed", `Error al cargar: ${parsed.data.message}`);
    if (parsed.data.t !== "ready") return this.#fail(plugin, "failed", "Respuesta de carga no válida");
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
      if (!declared.has(name)) throw new Error(`Define el componente ${name}, que no está en plugin.json`);
    for (const name of declared)
      if (!defined.has(name)) throw new Error(`plugin.json declara ${name}, pero el código no lo define`);
    for (const c of ready.components) {
      let schema: FieldSchema;
      try {
        schema = parseFieldSchema(c.schema, c.name);
      } catch (err) {
        throw new Error(`Esquema no admitido: ${(err as Error).message}`, { cause: err });
      }
      if (schema.type !== "object") throw new Error(`${c.name}: un componente debe ser un objeto`);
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
          `Esquema de reglas no admitido (no se podrán editar): ${(err as Error).message}`,
        );
      }
    }
    for (const log of ready.logs) this.#log(plugin, log.level, log.message);
  }

  /** Registra los componentes de los plugins cargados. Llamar antes de crear el `Runtime`. */
  registerComponents(registry: ComponentRegistry): void {
    for (const plugin of this.#plugins.values()) {
      for (const { type } of plugin.components.values()) registry.register(type);
      // Un prefab con datos no válidos no se ofrece en el editor.
      plugin.prefabs = plugin.prefabs.filter((prefab) => {
        for (const [name, data] of Object.entries(prefab.components)) {
          const type = registry.get(name);
          const ok = type?.schema.safeParse(data).success;
          if (!ok) {
            this.#log(plugin, "warn", `Prefab «${prefab.label}» descartado: ${name} no es válido`);
            return false;
          }
        }
        return true;
      });
    }
  }

  // ---------- consulta ----------

  get prefabs(): PluginPrefab[] {
    return [...this.#plugins.values()].filter((p) => this.#isRunning(p)).flatMap((p) => p.prefabs);
  }

  /** Esquema de un componente de plugin (para generar formularios en el editor). */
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

  /** Esquema de las reglas del Game Mode activo (para editarlas). */
  describeRules(): FieldSchema | undefined {
    const id = this.#gameMode?.id;
    return (id && this.#plugins.get(id)?.rules) || undefined;
  }

  /** UI declarada por los plugins en marcha. */
  ui(player = "local"): PluginUi[] {
    return [...this.#plugins.values()]
      .filter((p) => this.#isRunning(p) && (p.huds.has(player) || p.ui.hud || p.ui.screen))
      .map((p) => ({ pluginId: p.manifest.id, hud: p.huds.get(player) ?? p.ui.hud, screen: p.ui.screen }));
  }

  /** Un jugador pulsó un botón de la UI de un plugin. Solo se aceptan acciones que el plugin muestra. */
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

  // ---------- ejecución ----------

  /** Conecta el host al bucle del motor. */
  attach(runtime: Runtime): void {
    if (this.#runtime) throw new Error("El host de plugins ya está conectado a un runtime");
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

  /** Espera a que todos los plugins respondan al tick en curso (o a que venza su tiempo). Útil en tests y en el servidor. */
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
          // El sandbox ya no existe.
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

  // ---------- internos ----------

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
      return this.#fail(plugin, "disabled", "Envió un mensaje no válido");
    const result = parsed.data;
    if (!plugin.awaiting || plugin.awaiting.tick !== result.tick)
      return this.#fail(plugin, "disabled", "Respondió a un tick que no se le había pedido");
    if (result.commands.length > this.#options.maxCommandsPerTick)
      return this.#fail(plugin, "disabled", `Más de ${this.#options.maxCommandsPerTick} comandos en un tick`);
    plugin.inbox.push(result);
    const awaiting = plugin.awaiting;
    plugin.awaiting = null;
    awaiting.done();
  }

  #onSandboxError(plugin: Plugin, error: string): void {
    if (plugin.ready) return plugin.ready({ t: "fatal", message: error });
    if (this.#isRunning(plugin)) this.#fail(plugin, "crashed", `El sandbox falló: ${error}`);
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
      `No respondió en ${this.#options.hangTimeoutMs} ms (¿bucle infinito?). Se ha detenido el plugin.`,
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
        this.#fail(plugin, "crashed", `No se pudo enviar el tick: ${(err as Error).message}`);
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
        this.#log(plugin, "warn", `Comando rechazado (${command.op}): ${reason}`);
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
        return this.#fail(plugin, "disabled", `Desactivado: errores en ${plugin.errorTicks} ticks seguidos`);
    } else plugin.errorTicks = 0;

    const budget = plugin.manifest.limits.tickBudgetMs;
    plugin.overBudget = result.cpuMs > budget ? plugin.overBudget + 1 : Math.max(0, plugin.overBudget - 1);
    const { warnAfter, disableAfter } = this.#options.budget;
    if (plugin.overBudget >= disableAfter)
      return this.#fail(
        plugin,
        "disabled",
        `Desactivado: supera su presupuesto de ${budget} ms por tick de forma continuada`,
      );
    if (plugin.overBudget >= warnAfter && plugin.status === "active") {
      plugin.status = "warning";
      plugin.reason = `Supera su presupuesto de ${budget} ms por tick (último: ${result.cpuMs.toFixed(1)} ms)`;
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
        this.#log(plugin, "warn", `UI rechazada (${slot}): ${reason}`);
      };
      if (!plugin.granted.has(capability)) {
        reject(`falta la capacidad ${capability}`);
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
      this.#log(plugin, "warn", "Resultado de partida ignorado: solo lo decide el Game Mode activo");
      return;
    }
    const parsed = matchResultSchema.safeParse(victory);
    if (!parsed.success) {
      plugin.stats.rejected++;
      this.#log(plugin, "warn", "Resultado de partida no válido");
      return;
    }
    const result: MatchResult = {
      winners: parsed.data.winners,
      reason: parsed.data.reason,
      ...(parsed.data.time !== undefined ? { time: parsed.data.time } : {}),
      ...(parsed.data.details ? { details: parsed.data.details } : {}),
    };
    this.#match = { mode: plugin.manifest.id, status: "ended", result };
    this.#log(plugin, "info", `Partida terminada: ${result.reason}`);
    this.#changed();
  }

  /** Aplica un comando. Devuelve el motivo del rechazo o `null` si se aplicó. */
  #apply(world: World, plugin: Plugin, command: Command): string | null {
    const has = (c: Capability) => plugin.granted.has(c);
    const resolve = (e: number): Entity | undefined => (e < 0 ? plugin.refs.get(e) : e);
    // «Propias»: las que creó el plugin o las que llevan alguno de sus componentes (quien se lo puso
    // a la entidad autorizó que el plugin la controle). Destruir solo se permite sobre las creadas.
    const tagged = (e: Entity) =>
      world.exists(e) && world.componentsOf(e).some((c) => plugin.components.has(c.name));
    const canWrite = (e: Entity, destroy = false) =>
      has("world.write:any")
        ? world.exists(e)
        : has("world.write:own") && (plugin.owned.has(e) || (!destroy && tagged(e)));
    const writeDenied = (e: Entity) =>
      has("world.write:own") || has("world.write:any")
        ? world.exists(e)
          ? "la entidad no es del plugin ni lleva sus componentes (solo world.write:own)"
          : "la entidad no existe"
        : "falta la capacidad world.write:own";

    try {
      switch (command.op) {
        case "broadcast": {
          if (!has("net.broadcast")) return "falta la capacidad net.broadcast";
          if ((this.#tick - plugin.lastBroadcast) * (this.#runtime?.scheduler.fixedDt ?? 1 / 60) < 1)
            return "solo se admite un aviso por segundo";
          plugin.lastBroadcast = this.#tick;
          this.#options.onBroadcast(plugin.manifest.id, command.message);
          return null;
        }
        case "create": {
          if (!has("world.write:own") && !has("world.write:any")) return "falta la capacidad world.write:own";
          if (plugin.refs.has(command.ref)) return "id provisional repetido";
          if (plugin.owned.size >= plugin.manifest.limits.maxEntities)
            return `límite de ${plugin.manifest.limits.maxEntities} entidades alcanzado`;
          const entries = Object.entries(command.components).map(([name, data]) => ({
            type: world.registry.get(name),
            name,
            data,
          }));
          const unknown = entries.find((e) => !e.type);
          if (unknown) return `componente desconocido ${unknown.name}`;
          for (const e of entries) {
            const check = e.type!.schema.safeParse(e.data);
            if (!check.success) return `${e.name} no es válido: ${check.error.issues[0]?.message ?? ""}`;
          }
          // Las entidades de plugins son transitorias: no se guardan con el mundo (storage.world llegará más adelante).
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
          if (entity === undefined) return "id provisional desconocido";
          if (!canWrite(entity, command.op === "destroy")) return writeDenied(entity);
          if (command.op === "destroy") {
            world.destroy(entity);
            plugin.owned.delete(entity);
            return null;
          }
          const type = world.registry.get(command.component);
          if (!type) return `componente desconocido ${command.component}`;
          if (command.op === "remove") world.remove(entity, type);
          else {
            const check = type.schema.safeParse(command.data);
            if (!check.success)
              return `${command.component} no es válido: ${check.error.issues[0]?.message ?? ""}`;
            world.add(entity, type, command.data as never);
          }
          return null;
        }
        case "addVelocity":
        case "impulse": {
          if (!has("physics.impulse")) return "falta la capacidad physics.impulse";
          const entity = resolve(command.entity);
          if (entity === undefined || !world.exists(entity)) return "la entidad no existe";
          if (!command.v.every((n) => Number.isFinite(n) && Math.abs(n) <= MAX_IMPULSE))
            return "vector fuera de rango";
          const runtime = this.#runtime;
          if (!runtime) return "sin motor";
          const ok =
            command.op === "addVelocity"
              ? runtime.addVelocity(entity, command.v)
              : runtime.applyImpulse(entity, command.v);
          return ok ? null : "la entidad no es un personaje ni un cuerpo dinámico";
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

/** Adaptador para cualquier objeto con la interfaz de un Worker (Web Worker del navegador). */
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
      worker.addEventListener("error", (event) => onError(event.message ?? "error desconocido"));
      worker.addEventListener("messageerror", () => onError("mensaje no deserializable"));
    },
    terminate: () => worker.terminate(),
  };
}
