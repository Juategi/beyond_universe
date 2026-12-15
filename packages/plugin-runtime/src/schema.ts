/**
 * Esquemas de componentes de plugins. El plugin los declara con Zod dentro de su sandbox y los envía
 * como JSON Schema; el host acepta solo un subconjunto pequeño y seguro (sin `$ref`, sin `pattern`,
 * con límites de tamaño) y lo convierte a Zod. El editor usa la misma descripción para sus formularios.
 */
import { z } from "zod";

interface Common {
  title?: string;
  description?: string;
  default?: unknown;
}

export type FieldSchema =
  | (Common & { type: "number" | "integer"; minimum?: number; maximum?: number })
  | (Common & { type: "string"; enum?: string[]; minLength?: number; maxLength: number })
  | (Common & { type: "boolean" })
  | (Common & { type: "tuple"; items: FieldSchema[] })
  | (Common & { type: "array"; items: FieldSchema; minItems?: number; maxItems: number })
  | (Common & { type: "object"; properties: Record<string, FieldSchema>; required: string[] });

export class SchemaError extends Error {}

const LIMITS = { depth: 6, properties: 64, enum: 64, tuple: 16, maxItems: 1024, maxLength: 4096 };
const DEFAULT_MAX_LENGTH = 1024;
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/;

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown, path: string): number | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v))
    throw new SchemaError(`${path}: debe ser un número finito`);
  return v;
};
const shortText = (v: unknown, path: string, max = 300): string | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || v.length > max) throw new SchemaError(`${path}: texto no válido`);
  return v;
};

/** Valida y normaliza un JSON Schema (del subconjunto admitido). Lanza `SchemaError` con la ruta del problema. */
export function parseFieldSchema(input: unknown, path = "$", depth = 0): FieldSchema {
  if (depth > LIMITS.depth) throw new SchemaError(`${path}: demasiados niveles de anidación`);
  if (!isObject(input)) throw new SchemaError(`${path}: no es un esquema`);
  for (const key of ["$ref", "$defs", "definitions", "pattern", "anyOf", "oneOf", "allOf", "not", "if"]) {
    if (key in input) throw new SchemaError(`${path}: «${key}» no está admitido en componentes de plugins`);
  }
  const common: Common = {};
  const title = shortText(input.title, `${path}.title`, 64);
  const description = shortText(input.description, `${path}.description`);
  if (title !== undefined) common.title = title;
  if (description !== undefined) common.description = description;
  if ("default" in input) common.default = structuredClone(input.default);

  let field: FieldSchema;
  switch (input.type) {
    case "number":
    case "integer": {
      field = { ...common, type: input.type };
      // Zod exporta los enteros con límites ±MAX_SAFE_INTEGER; equivalen a no tener límite.
      const min = finite(input.minimum, `${path}.minimum`);
      const max = finite(input.maximum, `${path}.maximum`);
      if (min !== undefined && min > Number.MIN_SAFE_INTEGER) field.minimum = min;
      if (max !== undefined && max < Number.MAX_SAFE_INTEGER) field.maximum = max;
      break;
    }
    case "string": {
      const maxLength = finite(input.maxLength, `${path}.maxLength`) ?? DEFAULT_MAX_LENGTH;
      if (maxLength > LIMITS.maxLength)
        throw new SchemaError(`${path}: maxLength supera ${LIMITS.maxLength}`);
      field = { ...common, type: "string", maxLength };
      const minLength = finite(input.minLength, `${path}.minLength`);
      if (minLength !== undefined) field.minLength = minLength;
      if (input.enum !== undefined) {
        if (
          !Array.isArray(input.enum) ||
          input.enum.length === 0 ||
          input.enum.length > LIMITS.enum ||
          !input.enum.every((v) => typeof v === "string" && v.length <= 64)
        )
          throw new SchemaError(`${path}.enum: lista de textos no válida`);
        field.enum = [...(input.enum as string[])];
      }
      break;
    }
    case "boolean":
      field = { ...common, type: "boolean" };
      break;
    case "array": {
      if (Array.isArray(input.prefixItems)) {
        if (input.prefixItems.length === 0 || input.prefixItems.length > LIMITS.tuple)
          throw new SchemaError(`${path}: tupla de tamaño no admitido`);
        field = {
          ...common,
          type: "tuple",
          items: input.prefixItems.map((item, i) => parseFieldSchema(item, `${path}[${i}]`, depth + 1)),
        };
        break;
      }
      const maxItems = finite(input.maxItems, `${path}.maxItems`) ?? LIMITS.maxItems;
      if (maxItems > LIMITS.maxItems) throw new SchemaError(`${path}: maxItems supera ${LIMITS.maxItems}`);
      field = {
        ...common,
        type: "array",
        items: parseFieldSchema(input.items, `${path}[]`, depth + 1),
        maxItems,
      };
      const minItems = finite(input.minItems, `${path}.minItems`);
      if (minItems !== undefined) field.minItems = minItems;
      break;
    }
    case "object": {
      const props = input.properties ?? {};
      if (!isObject(props)) throw new SchemaError(`${path}.properties: no es un objeto`);
      const keys = Object.keys(props);
      if (keys.length > LIMITS.properties) throw new SchemaError(`${path}: demasiadas propiedades`);
      const properties: Record<string, FieldSchema> = {};
      for (const key of keys) {
        if (!KEY_RE.test(key)) throw new SchemaError(`${path}: nombre de propiedad no válido «${key}»`);
        properties[key] = parseFieldSchema(props[key], `${path}.${key}`, depth + 1);
      }
      const required = input.required ?? [];
      if (!Array.isArray(required) || !required.every((k) => typeof k === "string" && k in properties))
        throw new SchemaError(`${path}.required: lista no válida`);
      field = { ...common, type: "object", properties, required: [...(required as string[])] };
      break;
    }
    default:
      throw new SchemaError(`${path}: tipo «${String(input.type)}» no admitido`);
  }

  if (field.default !== undefined) {
    const check = fieldSchemaToZod({ ...field, default: undefined }).safeParse(field.default);
    if (!check.success) throw new SchemaError(`${path}.default: no cumple su propio esquema`);
  }
  return field;
}

/** Construye el validador Zod equivalente. */
export function fieldSchemaToZod(field: FieldSchema): z.ZodType {
  let schema: z.ZodType;
  switch (field.type) {
    case "number":
    case "integer": {
      let n = field.type === "integer" ? z.number().int() : z.number();
      if (field.minimum !== undefined) n = n.min(field.minimum);
      if (field.maximum !== undefined) n = n.max(field.maximum);
      schema = n;
      break;
    }
    case "string":
      if (field.enum) schema = z.enum(field.enum as [string, ...string[]]);
      else {
        let s = z.string().max(field.maxLength);
        if (field.minLength !== undefined) s = s.min(field.minLength);
        schema = s;
      }
      break;
    case "boolean":
      schema = z.boolean();
      break;
    case "tuple":
      schema = z.tuple(field.items.map(fieldSchemaToZod) as [z.ZodType, ...z.ZodType[]]);
      break;
    case "array": {
      let a = z.array(fieldSchemaToZod(field.items)).max(field.maxItems);
      if (field.minItems !== undefined) a = a.min(field.minItems);
      schema = a;
      break;
    }
    case "object": {
      const shape: Record<string, z.ZodType> = {};
      for (const [key, prop] of Object.entries(field.properties)) {
        const inner = fieldSchemaToZod(prop);
        shape[key] = prop.default !== undefined || field.required.includes(key) ? inner : inner.optional();
      }
      schema = z.strictObject(shape);
      break;
    }
  }
  return field.default !== undefined ? schema.default(structuredClone(field.default) as never) : schema;
}
