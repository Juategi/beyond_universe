import type { z } from "zod";

/** Entity identifier. Stable within a world and serializable. */
export type Entity = number;

/** Namespaced component name: `core:Transform`, `jump-pads:JumpPad`. */
export const COMPONENT_NAME_RE = /^[a-z][a-z0-9-]*:[A-Z][A-Za-z0-9]*$/;

/** Converts data from version `n` to `n + 1`. It receives a copy, which it may mutate. */
export type ComponentMigration = (data: unknown) => unknown;

export interface ComponentType<S extends z.ZodType = z.ZodType> {
  readonly name: string;
  /** Schema version. When you bump it, add the migration from the previous one. */
  readonly version: number;
  readonly schema: S;
  /** `migrations[n]` converts data from version n to n + 1. */
  readonly migrations: Readonly<Record<number, ComponentMigration>>;
}

export type ComponentData<C extends ComponentType> = z.output<C["schema"]>;
export type ComponentInput<C extends ComponentType> = z.input<C["schema"]>;

/**
 * Defines a component type. A component's data is always serializable JSON
 * and is validated with its Zod schema when added to the world.
 */
export function defineComponent<S extends z.ZodType>(
  name: string,
  schema: S,
  options: { version?: number; migrations?: Record<number, ComponentMigration> } = {},
): ComponentType<S> {
  if (!COMPONENT_NAME_RE.test(name)) {
    throw new Error(`Invalid component name: "${name}" (expected format: namespace:PascalCaseName)`);
  }
  const version = options.version ?? 1;
  if (!Number.isInteger(version) || version < 1) throw new Error(`Invalid version for ${name}: ${version}`);
  const migrations = Object.freeze({ ...options.migrations });
  for (const from of Object.keys(migrations).map(Number)) {
    if (!Number.isInteger(from) || from < 1 || from >= version) {
      throw new Error(`Invalid migration in ${name}: from v${from} (current version ${version})`);
    }
  }
  return Object.freeze({ name, version, schema, migrations });
}

export class MigrationError extends Error {}

/** Applies the migrations needed to bring `data` from version `from` to the current one. */
export function migrateComponentData(type: ComponentType, from: number, data: unknown): unknown {
  if (from > type.version) {
    throw new MigrationError(`Saved with version ${from}, newer than this engine's version ${type.version}`);
  }
  let current = structuredClone(data);
  for (let v = from; v < type.version; v++) {
    const migrate = type.migrations[v];
    if (!migrate) throw new MigrationError(`Missing migration from v${v} to v${v + 1}`);
    current = migrate(current);
  }
  return current;
}

export class ComponentRegistry {
  readonly #types = new Map<string, ComponentType>();

  register(...types: ComponentType[]): this {
    for (const type of types) {
      const existing = this.#types.get(type.name);
      if (existing && existing !== type) throw new Error(`A component is already registered as ${type.name}`);
      this.#types.set(type.name, type);
    }
    return this;
  }

  get(name: string): ComponentType | undefined {
    return this.#types.get(name);
  }

  has(name: string): boolean {
    return this.#types.has(name);
  }

  names(): string[] {
    return [...this.#types.keys()];
  }
}
