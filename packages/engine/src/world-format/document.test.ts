import genesis from "@universe/worlds/genesis.world.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { createCoreRegistry, Name, Transform } from "../components/core.js";
import { World } from "../ecs/world.js";
import { loadWorldDocument, parseWorldDocument, serializeWorld, type WorldDocument } from "./document.js";

const meta = (doc: WorldDocument) => {
  const { entities: _e, format: _f, formatVersion: _v, ...rest } = doc;
  return rest;
};

describe("formato de mundo", () => {
  it("genesis es válido y, sin el plugin jump-pads, conserva su plataforma como huérfana", () => {
    const doc = parseWorldDocument(genesis);
    const world = new World(createCoreRegistry());
    const report = loadWorldDocument(doc, world);
    expect(report.orphaned.map((o) => o.component)).toEqual(["jump-pads:JumpPad"]);
    expect(report.entities).toBe(doc.entities.length);
    expect(world.query(Name).length).toBeGreaterThan(0);
  });

  it("el modo de juego y sus reglas tienen valores por defecto", () => {
    const doc = parseWorldDocument({
      format: "universe.world",
      formatVersion: 1,
      id: "x",
      name: "X",
      engine: "0.1.0",
      entities: [],
    });
    expect(doc.gameMode).toBe("free");
    expect(doc.rules).toEqual({});
  });

  it("guardar y volver a cargar produce el mismo documento", () => {
    const doc = parseWorldDocument(genesis);
    const world = new World(createCoreRegistry());
    loadWorldDocument(doc, world);
    const saved = serializeWorld(world, meta(doc));
    const again = new World(createCoreRegistry());
    loadWorldDocument(saved, again);
    expect(serializeWorld(again, meta(doc))).toEqual(saved);
  });

  it("conserva componentes desconocidos o de otra versión como huérfanos", () => {
    const doc = parseWorldDocument({
      format: "universe.world",
      formatVersion: 1,
      id: "prueba",
      name: "Prueba",
      engine: "0.1.0",
      entities: [
        {
          id: 1,
          components: {
            "core:Transform": { v: 1, data: { position: [1, 2, 3] } },
            "jump-pads:JumpPad": { v: 1, data: { force: 12 } },
            "core:Name": { v: 7, data: { value: "futuro" } },
          },
        },
      ],
    });
    const world = new World(createCoreRegistry());
    const report = loadWorldDocument(doc, world);
    expect(report.orphaned.map((o) => o.component).sort()).toEqual(["core:Name", "jump-pads:JumpPad"]);
    expect(world.get(1, Transform)?.position).toEqual([1, 2, 3]);

    const saved = serializeWorld(world, meta(doc));
    expect(saved.entities[0]?.components["jump-pads:JumpPad"]).toEqual({ v: 1, data: { force: 12 } });
    expect(saved.entities[0]?.components["core:Name"]).toEqual({ v: 7, data: { value: "futuro" } });
  });

  it("no guarda entidades transitorias", () => {
    const world = new World(createCoreRegistry());
    const kept = world.create();
    world.add(kept, Name, { value: "se guarda" });
    const player = world.create({ transient: true });
    world.add(player, Name, { value: "jugador" });
    const saved = serializeWorld(world, {
      id: "x",
      name: "X",
      description: "",
      engine: "0.1.0",
      gameMode: "free",
      rules: {},
      plugins: {},
      settings: parseWorldDocument({
        format: "universe.world",
        formatVersion: 1,
        id: "x",
        name: "X",
        engine: "0.1.0",
        entities: [],
      }).settings,
    });
    expect(saved.entities.map((e) => e.id)).toEqual([kept]);
  });

  it("rechaza documentos mal formados", () => {
    expect(() => parseWorldDocument({ format: "otro", entities: [] })).toThrow(
      /No es un documento de mundo válido\. format: .*; formatVersion: .*\(y \d+ problemas más\)/,
    );
  });
});
