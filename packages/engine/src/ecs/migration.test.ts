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

describe("component migrations", () => {
  it("chains migrations v1 → v3 without touching the original", () => {
    const original = { hp: 40 };
    expect(migrateComponentData(Health, 1, original)).toEqual({ health: { current: 40, max: 100 } });
    expect(original).toEqual({ hp: 40 });
  });

  it("rejects out-of-range migrations when defining the component", () => {
    expect(() =>
      defineComponent("test:Bad", z.object({}), { version: 2, migrations: { 2: (d) => d } }),
    ).toThrow();
  });

  it("rejects data from a newer version", () => {
    expect(() => migrateComponentData(Health, 4, {})).toThrow(MigrationError);
  });

  it("migrates in memory when loading a world and reports it", () => {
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

  it("keeps the component as an orphan if a migration is missing", () => {
    const Partial = defineComponent("test:Partial", z.object({ b: z.number() }), {
      version: 3,
      migrations: { 2: (d) => d },
    });
    const world = new World(new ComponentRegistry().register(Partial));
    const report = loadWorldDocument(doc({ "test:Partial": { v: 1, data: { a: 1 } } }), world);
    expect(report.orphaned[0]?.reason).toMatch(/Missing migration from v1 to v2/);
    expect(world.orphansOf(1).get("test:Partial")?.data).toEqual({ a: 1 });
  });
});

describe("document format", () => {
  it("rejects documents in a newer format with a clear message", () => {
    expect(() => upgradeWorldDocument({ format: "universe.world", formatVersion: 99 })).toThrow(
      WorldFormatError,
    );
  });

  it("leaves a v1 document untouched", () => {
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
