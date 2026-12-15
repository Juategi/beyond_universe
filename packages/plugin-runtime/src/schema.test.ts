import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fieldSchemaToZod, parseFieldSchema } from "./schema.js";

const roundTrip = (schema: z.ZodType) =>
  fieldSchemaToZod(parseFieldSchema(z.toJSONSchema(schema, { io: "input" })));

describe("esquemas de componentes de plugins", () => {
  it("convierte objetos con números, enteros, textos, enumeraciones, tuplas y listas", () => {
    const zod = roundTrip(
      z.object({
        force: z.number().min(1).max(40).default(10).describe("Fuerza"),
        count: z.number().int(),
        label: z.string().max(20).optional(),
        mode: z.enum(["a", "b"]).default("a"),
        offset: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
        tags: z.array(z.string()).max(4).default([]),
        on: z.boolean().default(true),
      }),
    );
    expect(zod.parse({ count: 2 })).toEqual({
      force: 10,
      count: 2,
      mode: "a",
      offset: [0, 0, 0],
      tags: [],
      on: true,
    });
    expect(zod.safeParse({ count: 2, force: 99 }).success).toBe(false);
    expect(zod.safeParse({ count: 2.5 }).success).toBe(false);
    expect(zod.safeParse({ count: 1, mode: "c" }).success).toBe(false);
    expect(zod.safeParse({ count: 1, extra: true }).success).toBe(false);
    expect(zod.safeParse({ count: 1, tags: ["1", "2", "3", "4", "5"] }).success).toBe(false);
  });

  it("conserva títulos y descripciones para el editor", () => {
    const field = parseFieldSchema(
      z.toJSONSchema(z.object({ f: z.number().describe("Velocidad") }), { io: "input" }),
    );
    expect(field.type === "object" && field.properties.f?.description).toBe("Velocidad");
  });

  it("rechaza lo que no está en el subconjunto seguro", () => {
    expect(() => parseFieldSchema({ type: "string", pattern: "(a+)+$" })).toThrow(/pattern/);
    expect(() => parseFieldSchema({ $ref: "#/x" })).toThrow(/\$ref/);
    expect(() => parseFieldSchema({ anyOf: [] })).toThrow(/anyOf/);
    expect(() => parseFieldSchema({ type: "string", maxLength: 1e7 })).toThrow(/maxLength/);
    expect(() =>
      parseFieldSchema({ type: "object", properties: { __proto__x: { type: "number" } } }),
    ).not.toThrow();
    expect(() => parseFieldSchema({ type: "object", properties: { "a-b": { type: "number" } } })).toThrow(
      /propiedad/,
    );
    expect(() => parseFieldSchema({ type: "number", default: "x" })).toThrow(/default/);
    let deep: Record<string, unknown> = { type: "number" };
    for (let i = 0; i < 10; i++) deep = { type: "object", properties: { a: deep } };
    expect(() => parseFieldSchema(deep)).toThrow(/anidación/);
  });

  it("limita la longitud de los textos aunque el plugin no la indique", () => {
    const zod = fieldSchemaToZod(parseFieldSchema({ type: "string" }));
    expect(zod.safeParse("x".repeat(2000)).success).toBe(false);
  });
});
