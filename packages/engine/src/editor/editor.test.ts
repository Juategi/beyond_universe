import genesis from "@universe/worlds/genesis.world.json" with { type: "json" };
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Name, PhysicsBody, Renderable, SpawnPoint, Transform } from "../components/core.js";
import { LOCAL_PLAYER, PlayerInputs } from "../input/actions.js";
import { loadHavokForNode } from "../node.js";
import type { HavokModule } from "../physics/havok.js";
import { createHeadlessRenderer } from "../renderer.js";
import { createRuntime, type Runtime } from "../runtime.js";
import { MemoryBackend } from "../storage/kv.js";
import { WorldStore } from "../storage/world-store.js";
import { Editor } from "./editor.js";

let havok: HavokModule;
const open: { rt: Runtime; editor: Editor }[] = [];

beforeAll(async () => {
  havok = await loadHavokForNode();
});
afterEach(() => {
  for (const { rt, editor } of open.splice(0)) {
    editor.dispose();
    rt.dispose();
  }
});

function boot(world: unknown = genesis) {
  const rt = createRuntime({ renderer: createHeadlessRenderer(), havok, world });
  const editor = new Editor(rt);
  open.push({ rt, editor });
  return { rt, editor };
}

const byName = (rt: Runtime, value: string) =>
  rt.world.query(Name).find((e) => rt.world.require(e, Name).value === value)!;

describe("Editor", () => {
  it("coloca prefabs validando todos sus componentes", () => {
    const { rt, editor } = boot();
    const e = editor.placePrefab(
      {
        label: "Pilar",
        components: {
          "core:Transform": { position: [0, 2, 0] },
          "core:Renderable": { shape: { kind: "cylinder", height: 4, diameter: 0.5 } },
        },
      },
      [3, 2, 3],
    );
    expect(rt.world.require(e, Transform).position).toEqual([3, 2, 3]);
    expect(rt.world.require(e, Name).value).toMatch(/^Pilar \d+$/);
    expect(editor.state.selected).toBe(e);
    editor.undo();
    expect(rt.world.exists(e)).toBe(false);

    const before = rt.world.entityCount;
    expect(() =>
      editor.placePrefab({ label: "Malo", components: { "core:Renderable": { shape: { kind: "nada" } } } }),
    ).toThrow();
    expect(() => editor.placePrefab({ label: "Raro", components: { "x:Desconocido": {} } })).toThrow(
      /desconocido/,
    );
    expect(rt.world.entityCount).toBe(before);
  });

  it("coloca primitivas con malla y cuerpo físico, y las selecciona", () => {
    const { rt, editor } = boot();
    const e = editor.place("box", [10, 0.5, -10]);
    rt.step(1);
    expect(rt.world.require(e, Renderable).shape.kind).toBe("box");
    expect(rt.world.require(e, PhysicsBody).motion).toBe("static");
    expect(rt.bridge.getNode(e)).toBeDefined();
    expect(rt.physics.hasBody(e)).toBe(true);
    expect(editor.state.selected).toBe(e);
    expect(editor.state.dirty).toBe(true);
  });

  it("coloca puntos de aparición sin malla de juego", () => {
    const { rt, editor } = boot();
    const e = editor.place("spawn", [3, 1.2, 3]);
    expect(rt.world.has(e, SpawnPoint)).toBe(true);
    expect(rt.world.has(e, Renderable)).toBe(false);
  });

  it("deshacer y rehacer restauran exactamente la entidad borrada", () => {
    const { rt, editor } = boot();
    const block = byName(rt, "Bloque de referencia");
    const before = rt.world.componentsOf(block);
    editor.remove(block);
    expect(rt.world.exists(block)).toBe(false);
    editor.undo();
    expect(rt.world.componentsOf(block)).toEqual(before);
    rt.step(1);
    expect(rt.physics.hasBody(block)).toBe(true);
    editor.redo();
    expect(rt.world.exists(block)).toBe(false);
  });

  it("al mover un objeto estático su cuerpo físico se reconstruye en la nueva posición", () => {
    const { rt, editor } = boot();
    const player = rt.spawnPlayer();
    rt.step(30);
    const block = byName(rt, "Bloque de referencia");
    // Poner el bloque delante del jugador (+Z) y caminar hacia él: debe frenarle.
    editor.update(block, Transform, { position: [0, 1, 3], rotation: [0, 0, 0, 1], scale: [1, 1, 1] });
    rt.world.requireResource(PlayerInputs).set(LOCAL_PLAYER, {
      move: { x: 0, y: 1 },
      jump: false,
      sprint: false,
      yaw: 0,
    });
    rt.step(120);
    const z = rt.world.require(player, Transform).position[2];
    expect(z).toBeLessThan(3 - 1 - 0.3);
    expect(z).toBeGreaterThan(1);
  });

  it("duplica entidades desplazadas y con nombre propio", () => {
    const { rt, editor } = boot();
    const block = byName(rt, "Bloque de referencia");
    const copy = editor.duplicate(block)!;
    expect(rt.world.require(copy, Name).value).toBe("Bloque de referencia (copia)");
    expect(rt.world.require(copy, Transform).position[0]).toBeCloseTo(
      rt.world.require(block, Transform).position[0] + 1.5,
    );
    editor.undo();
    expect(rt.world.exists(copy)).toBe(false);
  });

  it("no permite editar al personaje del jugador", () => {
    const { rt, editor } = boot();
    const player = rt.spawnPlayer();
    editor.select(player);
    expect(editor.state.selected).toBeNull();
    editor.remove(player);
    expect(rt.world.exists(player)).toBe(true);
  });

  it("rechaza datos no válidos sin tocar la entidad ni el historial", () => {
    const { rt, editor } = boot();
    const block = byName(rt, "Bloque de referencia");
    const before = rt.world.componentsOf(block);
    expect(() => editor.update(block, PhysicsBody, { motion: "dynamic", mass: -5 } as never)).toThrow();
    expect(rt.world.componentsOf(block)).toEqual(before);
    expect(editor.state.canUndo).toBe(false);
  });

  it("controla los cambios sin guardar", () => {
    const { editor } = boot();
    expect(editor.state.dirty).toBe(false);
    editor.place("box");
    editor.markSaved();
    expect(editor.state.dirty).toBe(false);
    editor.place("sphere");
    expect(editor.state.dirty).toBe(true);
    editor.undo();
    expect(editor.state.dirty).toBe(false);
  });

  it("el modo edición pausa la simulación", () => {
    const { rt } = boot();
    const crate = byName(rt, "Caja");
    rt.setMode("edit");
    rt.step(120);
    expect(rt.scheduler.tickCount).toBe(0);
    expect(rt.world.require(crate, Transform).position[1]).toBe(4);
    rt.setMode("play");
    rt.step(120);
    expect(rt.world.require(crate, Transform).position[1]).toBeLessThan(1);
  });
});

describe("ida y vuelta: editar → guardar → recargar", () => {
  it("el mundo recargado es idéntico al guardado", async () => {
    const store = new WorldStore(new MemoryBackend());
    const first = boot();
    first.rt.spawnPlayer();
    const box = first.editor.place("box", [5, 0.5, -5]);
    first.editor.update(box, Renderable, {
      shape: { kind: "box", size: [2, 1, 3] },
      material: { color: "#ff8800", style: "wireframe" },
    });
    first.editor.remove(byName(first.rt, "Rampa"));
    first.editor.place("spawn", [-4, 1.2, -4]);
    first.rt.step(30);
    const saved = first.rt.save();
    await store.save(saved);

    const loaded = await store.load("genesis");
    const second = boot(loaded);
    expect(second.rt.loadReport.orphaned.map((o) => o.component)).toEqual(["jump-pads:JumpPad"]);
    expect(second.rt.save()).toEqual(saved);
    expect(second.rt.world.require(box, Renderable).material.color).toBe("#ff8800");
  });
});
