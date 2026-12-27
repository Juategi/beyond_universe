import type { z } from "zod";
import type { Capability } from "./capabilities.js";
import type { UiNode } from "./ui.js";

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

/**
 * Entity id. Entities created by a plugin first get a negative provisional id, valid in its own
 * commands; `ctx.world.resolve` returns the final one once the engine assigns it.
 */
export type EntityId = number;

/** Component defined by a plugin. Its full name is `<plugin id>:<key>`. */
export interface PluginComponent<S extends z.ZodType = z.ZodType> {
  readonly kind: "universe.component";
  readonly schema: S;
  /** Schema version. Migrations for plugin components will come later. */
  readonly version: number;
}

/**
 * Declares a data component. The schema is converted to JSON Schema so that the engine can validate
 * the data and the editor can generate the form. Use simple types: objects, numbers, integers, strings,
 * booleans, enums, lists and tuples, with `.default()`, `.min()`, `.max()` and `.describe()`.
 */
export function component<S extends z.ZodType>(
  schema: S,
  options: { version?: number } = {},
): PluginComponent<S> {
  const version = options.version ?? 1;
  if (!Number.isInteger(version) || version < 1) throw new Error(`Invalid component version: ${version}`);
  return { kind: "universe.component", schema, version };
}

/** Read-only view of an entity in the current tick. Contains only the components in the query. */
export interface EntityView {
  readonly id: EntityId;
  /** This plugin created the entity. */
  readonly owned: boolean;
  get<T = unknown>(component: string): T | undefined;
  has(component: string): boolean;
}

/** A player's abstract actions (never keys). */
export interface PlayerInputView {
  move: { x: number; y: number };
  jump: boolean;
  sprint: boolean;
  yaw: number;
}

/** Connected player (no personal data): their id and their character's entity. */
export interface PlayerInfo {
  id: string;
  entity: EntityId;
}

/** Result of a match. An empty `winners` means nobody won (e.g. time ran out). */
export interface MatchResult {
  winners: string[];
  reason: string;
  /** Duration in seconds, if the mode measures it. */
  time?: number;
  /** Extra data for the final screen (splits, scores…). */
  details?: { label: string; value: string }[];
}

/**
 * API passed to a plugin. Each method checks its capability and throws `CapabilityError` if it is missing.
 * Writes are not applied immediately: they form a batch that the engine validates (capabilities, entity
 * ownership, schemas) and applies at the start of the next tick.
 */
export interface PluginContext {
  readonly pluginId: string;
  readonly permissions: ReadonlySet<Capability>;
  /** Fixed engine tick at which the snapshot was taken. */
  readonly tick: number;
  /** Simulation seconds since the plugin started receiving ticks. */
  readonly time: number;
  /** Duration of a fixed tick in seconds (to convert ticks to time). */
  readonly fixedDt: number;
  log(...values: unknown[]): void;
  warn(...values: unknown[]): void;
  readonly world: {
    /** Creates an entity owned by the plugin (transient: not saved with the world). Requires `world.write:own`. */
    create(components: Record<string, unknown>): EntityId;
    /**
     * Replaces a component. With `world.write:own`: entities created by the plugin or that carry
     * one of its components. With `world.write:any` (Game Modes): any entity.
     */
    set(entity: EntityId, component: string, data: unknown): void;
    remove(entity: EntityId, component: string): void;
    /** With `world.write:own`, only entities created by the plugin. */
    destroy(entity: EntityId): void;
    /** Final id of an entity created with a provisional id (or the same id if it is already final). */
    resolve(entity: EntityId): EntityId | undefined;
  };
  readonly physics: {
    /** Adds a velocity change (m/s) to a character or dynamic body. Requires `physics.impulse`. */
    addVelocity(entity: EntityId, deltaV: Vec3): void;
    /** Impulse (N·s) on a dynamic body. Characters have no mass: use `addVelocity`. */
    impulse(entity: EntityId, impulse: Vec3): void;
  };
  readonly input: {
    /** The player's input in the current tick. Requires `input.read`. */
    get(playerId: string): PlayerInputView | undefined;
  };
  readonly players: {
    /** Connected players. Requires `players.read`. */
    list(): PlayerInfo[];
  };
  readonly net: {
    /** Text notice for the whole room. Requires net.broadcast. */
    broadcast(message: string): void;
  };
  readonly ui: {
    /** Shared HUD, or one for a specific player. `null` removes the element. Requires `ui.hud`. */
    setHud(node: UiNode | null, player?: string): void;
    /** Overlay screen (or `null` to close it). Requires `ui.panel`. */
    setScreen(node: UiNode | null): void;
  };
}

type QueryMap = Record<string, readonly string[]>;

export interface SystemDefinition<Q extends QueryMap = QueryMap> {
  name: string;
  /**
   * Queries by name: each one is the list of components the entities must have.
   * Without `world.read`, they only return entities created by the plugin itself.
   */
  queries: Q;
  onTick(ctx: PluginContext, results: { [K in keyof Q]: EntityView[] }, dt: number): void;
}

/** Template the editor can place: components by full name. */
export interface PrefabDefinition {
  label: string;
  description?: string;
  components: Record<string, unknown>;
}

export interface PluginDefinition {
  components?: Record<string, PluginComponent>;
  prefabs?: Record<string, PrefabDefinition>;
  systems?: SystemDefinition[];
  /** Called once on load. The world is not available yet: writes go in the ticks. */
  onLoad?(ctx: PluginContext): void;
  /** Called when the plugin is unloaded, if the engine gives it time (not guaranteed). */
  onUnload?(ctx: PluginContext): void;
  /** A player pressed one of this plugin's buttons (`ui.button`). Called at the start of the tick. */
  onUiAction?(ctx: PluginContext, action: string, playerId: string): void;
}

/**
 * A Game Mode is a `kind: "gamemode"` plugin with rules and a match lifecycle. It can have its own
 * components, systems, prefabs and UI, like any other plugin.
 */
export interface GameModeDefinition<R extends z.ZodType = z.ZodType> extends PluginDefinition {
  /** Schema of the configurable rules (saved in the world's `rules` field). */
  rules?: R;
  /** First tick of the match: the world is now available. */
  onStart?(ctx: PluginContext, rules: z.output<R>): void;
  /** Requires `players.read`. */
  onPlayerJoin?(ctx: PluginContext, player: PlayerInfo): void;
  onPlayerLeave?(ctx: PluginContext, player: PlayerInfo): void;
  /** Called after the systems on every tick. Returning a result ends the match. */
  checkVictory?(ctx: PluginContext): MatchResult | null;
  onEnd?(ctx: PluginContext, result: MatchResult): void;
}

/** Entry point of a Game Mode: `export default defineGameMode({ ... })`. */
export function defineGameMode<R extends z.ZodType>(
  definition: GameModeDefinition<R>,
): GameModeDefinition<R> {
  return definition;
}

/** Entry point of a plugin: `export default definePlugin({ ... })`. */
export function definePlugin<const D extends PluginDefinition>(definition: D): D {
  return definition;
}

/** Type helper that gives `results` the keys of `queries`. */
export function defineSystem<const Q extends QueryMap>(system: SystemDefinition<Q>): SystemDefinition<Q> {
  return system;
}

/** Thrown when an API is used without the matching capability. */
export class CapabilityError extends Error {
  constructor(readonly capability: Capability | Capability[]) {
    const list = Array.isArray(capability) ? capability.join(" or ") : capability;
    super(`Missing capability ${list}`);
    this.name = "CapabilityError";
  }
}
