import type { z } from "zod";

/** Identificador de entidad. Estable dentro de un mundo y serializable. */
export type Entity = number;

/** Nombre de componente con espacio de nombres: `core:Transform`, `jump-pads:JumpPad`. */
export const COMPONENT_NAME_RE = /^[a-z][a-z0-9-]*:[A-Z][A-Za-z0-9]*$/;

export interface ComponentType<S extends z.ZodType = z.ZodType> {
  readonly name: string;
  /** Versión del esquema. Cambiarla exige una migración (Fase 2). */
  readonly version: number;
  readonly schema: S;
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
  options: { version?: number } = {},
): ComponentType<S> {
  if (!COMPONENT_NAME_RE.test(name)) {
    throw new Error(
      `Nombre de componente no válido: "${name}" (formato esperado: espacio:NombreEnPascalCase)`,
    );
  }
  const version = options.version ?? 1;
  if (!Number.isInteger(version) || version < 1)
    throw new Error(`Versión no válida para ${name}: ${version}`);
  return Object.freeze({ name, version, schema });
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
