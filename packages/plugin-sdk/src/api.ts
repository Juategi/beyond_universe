import type { z } from "zod";
import type { Capability } from "./capabilities.js";
import type { UiNode } from "./ui.js";

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

/**
 * Id de entidad. Las entidades que crea un plugin reciben primero un id provisional negativo,
 * válido en sus propios comandos; `ctx.world.resolve` devuelve el definitivo cuando el motor lo asigna.
 */
export type EntityId = number;

/** Componente definido por un plugin. Su nombre completo es `<id del plugin>:<clave>`. */
export interface PluginComponent<S extends z.ZodType = z.ZodType> {
  readonly kind: "universe.component";
  readonly schema: S;
  /** Versión del esquema. Las migraciones de componentes de plugins llegarán más adelante. */
  readonly version: number;
}

/**
 * Declara un componente de datos. El esquema se convierte a JSON Schema para que el motor valide
 * los datos y el editor genere el formulario. Usa tipos simples: objetos, números, enteros, textos,
 * booleanos, enumeraciones, listas y tuplas, con `.default()`, `.min()`, `.max()` y `.describe()`.
 */
export function component<S extends z.ZodType>(
  schema: S,
  options: { version?: number } = {},
): PluginComponent<S> {
  const version = options.version ?? 1;
  if (!Number.isInteger(version) || version < 1)
    throw new Error(`Versión de componente no válida: ${version}`);
  return { kind: "universe.component", schema, version };
}

/** Vista de solo lectura de una entidad en el tick actual. Contiene solo los componentes de la consulta. */
export interface EntityView {
  readonly id: EntityId;
  /** La entidad la creó este plugin. */
  readonly owned: boolean;
  get<T = unknown>(component: string): T | undefined;
  has(component: string): boolean;
}

/** Acciones abstractas de un jugador (nunca teclas). */
export interface PlayerInputView {
  move: { x: number; y: number };
  jump: boolean;
  sprint: boolean;
  yaw: number;
}

/** Jugador conectado (sin datos personales): su id y la entidad de su personaje. */
export interface PlayerInfo {
  id: string;
  entity: EntityId;
}

/** Resultado de una partida. `winners` vacío significa que nadie ganó (p. ej. tiempo agotado). */
export interface MatchResult {
  winners: string[];
  reason: string;
  /** Duración en segundos, si el modo la mide. */
  time?: number;
  /** Datos extra para la pantalla final (parciales, puntuaciones…). */
  details?: { label: string; value: string }[];
}

/**
 * API que recibe un plugin. Cada método comprueba su capacidad y lanza `CapabilityError` si falta.
 * Las escrituras no se aplican al instante: forman un lote que el motor valida (capacidades, propiedad
 * de las entidades, esquemas) y aplica al principio del siguiente tick.
 */
export interface PluginContext {
  readonly pluginId: string;
  readonly permissions: ReadonlySet<Capability>;
  /** Tick fijo del motor en el que se tomó la instantánea. */
  readonly tick: number;
  /** Segundos de simulación desde que el plugin empezó a recibir ticks. */
  readonly time: number;
  /** Duración de un tick fijo en segundos (para convertir ticks en tiempo). */
  readonly fixedDt: number;
  log(...values: unknown[]): void;
  warn(...values: unknown[]): void;
  readonly world: {
    /** Crea una entidad propia (transitoria: no se guarda con el mundo). Requiere `world.write:own`. */
    create(components: Record<string, unknown>): EntityId;
    /**
     * Reemplaza un componente. Con `world.write:own`: entidades creadas por el plugin o que llevan
     * alguno de sus componentes. Con `world.write:any` (Game Modes): cualquiera.
     */
    set(entity: EntityId, component: string, data: unknown): void;
    remove(entity: EntityId, component: string): void;
    /** Con `world.write:own`, solo entidades creadas por el plugin. */
    destroy(entity: EntityId): void;
    /** Id definitivo de una entidad creada con un id provisional (o el mismo id si ya lo es). */
    resolve(entity: EntityId): EntityId | undefined;
  };
  readonly physics: {
    /** Suma un cambio de velocidad (m/s) a un personaje o cuerpo dinámico. Requiere `physics.impulse`. */
    addVelocity(entity: EntityId, deltaV: Vec3): void;
    /** Impulso (N·s) sobre un cuerpo dinámico. Los personajes no tienen masa: usa `addVelocity`. */
    impulse(entity: EntityId, impulse: Vec3): void;
  };
  readonly input: {
    /** Entrada del jugador en el tick actual. Requiere `input.read`. */
    get(playerId: string): PlayerInputView | undefined;
  };
  readonly players: {
    /** Jugadores conectados. Requiere `players.read`. */
    list(): PlayerInfo[];
  };
  readonly net: {
    /** Aviso de texto para toda la sala. Requiere net.broadcast. */
    broadcast(message: string): void;
  };
  readonly ui: {
    /** HUD común o para un jugador concreto. `null` quita el elemento. Requiere `ui.hud`. */
    setHud(node: UiNode | null, player?: string): void;
    /** Pantalla superpuesta (o `null` para cerrarla). Requiere `ui.panel`. */
    setScreen(node: UiNode | null): void;
  };
}

type QueryMap = Record<string, readonly string[]>;

export interface SystemDefinition<Q extends QueryMap = QueryMap> {
  name: string;
  /**
   * Consultas por nombre: cada una es la lista de componentes que deben tener las entidades.
   * Sin `world.read`, solo devuelven entidades creadas por el propio plugin.
   */
  queries: Q;
  onTick(ctx: PluginContext, results: { [K in keyof Q]: EntityView[] }, dt: number): void;
}

/** Plantilla que el editor puede colocar: componentes por nombre completo. */
export interface PrefabDefinition {
  label: string;
  description?: string;
  components: Record<string, unknown>;
}

export interface PluginDefinition {
  components?: Record<string, PluginComponent>;
  prefabs?: Record<string, PrefabDefinition>;
  systems?: SystemDefinition[];
  /** Se llama una vez al cargar. El mundo aún no está disponible: las escrituras van en los ticks. */
  onLoad?(ctx: PluginContext): void;
  /** Se llama al descargar el plugin, si el motor le da tiempo (no se garantiza). */
  onUnload?(ctx: PluginContext): void;
  /** Un jugador pulsó un botón (`ui.button`) de este plugin. Se llama al principio del tick. */
  onUiAction?(ctx: PluginContext, action: string, playerId: string): void;
}

/**
 * Un Game Mode es un plugin `kind: "gamemode"` con reglas y ciclo de partida. Puede tener sus propios
 * componentes, sistemas, prefabs y UI, igual que cualquier plugin.
 */
export interface GameModeDefinition<R extends z.ZodType = z.ZodType> extends PluginDefinition {
  /** Esquema de las reglas configurables (se guardan en el campo `rules` del mundo). */
  rules?: R;
  /** Primer tick de la partida: el mundo ya está disponible. */
  onStart?(ctx: PluginContext, rules: z.output<R>): void;
  /** Requiere `players.read`. */
  onPlayerJoin?(ctx: PluginContext, player: PlayerInfo): void;
  onPlayerLeave?(ctx: PluginContext, player: PlayerInfo): void;
  /** Se llama después de los sistemas en cada tick. Devolver un resultado termina la partida. */
  checkVictory?(ctx: PluginContext): MatchResult | null;
  onEnd?(ctx: PluginContext, result: MatchResult): void;
}

/** Punto de entrada de un Game Mode: `export default defineGameMode({ ... })`. */
export function defineGameMode<R extends z.ZodType>(
  definition: GameModeDefinition<R>,
): GameModeDefinition<R> {
  return definition;
}

/** Punto de entrada de un plugin: `export default definePlugin({ ... })`. */
export function definePlugin<const D extends PluginDefinition>(definition: D): D {
  return definition;
}

/** Ayuda de tipos para que `results` tenga las claves de `queries`. */
export function defineSystem<const Q extends QueryMap>(system: SystemDefinition<Q>): SystemDefinition<Q> {
  return system;
}

/** Se lanza al usar una API sin la capacidad correspondiente. */
export class CapabilityError extends Error {
  constructor(readonly capability: Capability | Capability[]) {
    const list = Array.isArray(capability) ? capability.join(" o ") : capability;
    super(`Falta la capacidad ${list}`);
    this.name = "CapabilityError";
  }
}
