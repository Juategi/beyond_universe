import { z } from "zod";
import { describe, expect, it } from "vitest";
import {
  loadWorldDocument,
  parseWorldDocument,
  serializeWorld,
  upgradeWorldDocument,
  WorldFormatError,
} from "../world-format/document.js";
import { ComponentRegistry, defineComponent, migrateComponentData, MigrationError, World } from "./index.js";

// v1: { hp: number } → v2: { health: number } → v3: { health: { current, max } }
const Health = defineComponent(
  "test:Health",
  z.object({ health: z.object({ current: z.number(), max: z.number() }) }),
  {
    version: 3,
    migrations: {
      1: (d) => ({ health: (d as { hp: number }).hp }),
      2: (d) => ({ health: { current: (d as { health: number }).health, max: 100 } }),
    },
  },
);

const doc = (components: Record<string, { v: number; data: unknown }>) =>
  parseWorldDocument({
    format: "universe.world",
    formatVersion: 1,
    id: "m",
    name: "M",
    engine: "0.1.0",
    entities: [{ id: 1, components }],
  });

describe("migraciones de componentes", () => {
  it("encadena migraciones v1 → v3 sin tocar el original", () => {
    const original = { hp: 40 };
    expect(migrateComponentData(Health, 1, original)).toEqual({ health: { current: 40, max: 100 } });
    expect(original).toEqual({ hp: 40 });
  });

  it("no acepta migraciones fuera de rango al definir el componente", () => {
    expect(() =>
      defineComponent("test:Bad", z.object({}), { version: 2, migrations: { 2: (d) => d } }),
    ).toThrow();
  });

  it("rechaza datos de una versión más nueva", () => {
    expect(() => migrateComponentData(Health, 4, {})).toThrow(MigrationError);
  });

  it("al cargar un mundo migra en memoria y lo informa", () => {
    const d = doc({ "test:Health": { v: 1, data: { hp: 7 } } });
    const world = new World(new ComponentRegistry().register(Health));
    const report = loadWorldDocument(d, world);
    expect(report.migrated).toEqual([{ entity: 1, component: "test:Health", from: 1, to: 3 }]);
    expect(world.get(1, Health)).toEqual({ health: { current: 7, max: 100 } });
    expect(d.entities[0]?.components["test:Health"]).toEqual({ v: 1, data: { hp: 7 } });

    const saved = serializeWorld(world, {
      id: "m",
      name: "M",
      description: "",
      engine: "0.1.0",
      gameMode: "free",
      rules: {},
      plugins: {},
      settings: d.settings,
    });
    expect(saved.entities[0]?.components["test:Health"]?.v).toBe(3);
  });

  it("si falta una migración, conserva el componente como huérfano", () => {
    const Partial = defineComponent("test:Partial", z.object({ b: z.number() }), {
      version: 3,
      migrations: { 2: (d) => d },
    });
    const world = new World(new ComponentRegistry().register(Partial));
    const report = loadWorldDocument(doc({ "test:Partial": { v: 1, data: { a: 1 } } }), world);
    expect(report.orphaned[0]?.reason).toMatch(/Falta la migración de v1 a v2/);
    expect(world.orphansOf(1).get("test:Partial")?.data).toEqual({ a: 1 });
  });
});

describe("formato de documento", () => {
  it("rechaza documentos de un formato más nuevo con un mensaje claro", () => {
    expect(() => upgradeWorldDocument({ format: "universe.world", formatVersion: 99 })).toThrow(
      WorldFormatError,
    );
  });

  it("deja intacto un documento v1", () => {
    const input = {
      format: "universe.world",
      formatVersion: 1,
      id: "a",
      name: "A",
      engine: "0.1.0",
      entities: [],
    };
    expect(upgradeWorldDocument(input)).toEqual(input);
  });
});
