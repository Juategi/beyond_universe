import type { z } from "zod";

/** Identificador de entidad. Estable dentro de un mundo y serializable. */
export type Entity = number;

/** Nombre de componente con espacio de nombres: `core:Transform`, `jump-pads:JumpPad`. */
export const COMPONENT_NAME_RE = /^[a-z][a-z0-9-]*:[A-Z][A-Za-z0-9]*$/;

/** Convierte los datos de la versión `n` a la `n + 1`. Recibe una copia: puede mutarla. */
export type ComponentMigration = (data: unknown) => unknown;

export interface ComponentType<S extends z.ZodType = z.ZodType> {
  readonly name: string;
  /** Versión del esquema. Al subirla hay que añadir la migración desde la anterior. */
  readonly version: number;
  readonly schema: S;
  /** `migrations[n]` convierte datos de la versión n a la n + 1. */
  readonly migrations: Readonly<Record<number, ComponentMigration>>;
}

export type ComponentData<C extends ComponentType> = z.output<C["schema"]>;
export type ComponentInput<C extends ComponentType> = z.input<C["schema"]>;

/**
 * Define un tipo de componente. Los datos de un componente son siempre JSON serializable
 * y se validan con su esquema Zod al añadirlos al mundo.
 */
export function defineComponent<S extends z.ZodType>(
  name: string,
  schema: S,
  options: { version?: number; migrations?: Record<number, ComponentMigration> } = {},
): ComponentType<S> {
  if (!COMPONENT_NAME_RE.test(name)) {
    throw new Error(
      `Nombre de componente no válido: "${name}" (formato esperado: espacio:NombreEnPascalCase)`,
    );
  }
  const version = options.version ?? 1;
  if (!Number.isInteger(version) || version < 1)
    throw new Error(`Versión no válida para ${name}: ${version}`);
  const migrations = Object.freeze({ ...options.migrations });
  for (const from of Object.keys(migrations).map(Number)) {
    if (!Number.isInteger(from) || from < 1 || from >= version) {
      throw new Error(`Migración no válida en ${name}: desde v${from} (versión actual ${version})`);
    }
  }
  return Object.freeze({ name, version, schema, migrations });
}

export class MigrationError extends Error {}

/** Aplica las migraciones necesarias para llevar `data` de la versión `from` a la actual. */
export function migrateComponentData(type: ComponentType, from: number, data: unknown): unknown {
  if (from > type.version) {
    throw new MigrationError(
      `Guardado con la versión ${from}, más nueva que la ${type.version} de este motor`,
    );
  }
  let current = structuredClone(data);
  for (let v = from; v < type.version; v++) {
    const migrate = type.migrations[v];
    if (!migrate) throw new MigrationError(`Falta la migración de v${v} a v${v + 1}`);
    current = migrate(current);
  }
  return current;
}

export class ComponentRegistry {
  readonly #types = new Map<string, ComponentType>();

  register(...types: ComponentType[]): this {
    for (const type of types) {
      const existing = this.#types.get(type.name);
      if (existing && existing !== type)
        throw new Error(`Ya existe un componente registrado como ${type.name}`);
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
