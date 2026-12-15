import genesis from "@universe/worlds/genesis.world.json" with { type: "json" };
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Name, PhysicsBody, Renderable, Transform } from "./components/core.js";
import { LOCAL_PLAYER, PlayerInputs, type PlayerInput } from "./input/actions.js";
import { loadHavokForNode } from "./node.js";
import type { HavokModule } from "./physics/havok.js";
import { createHeadlessRenderer } from "./renderer.js";
import { createRuntime, type Runtime } from "./runtime.js";

let havok: HavokModule;
let runtime: Runtime | undefined;

beforeAll(async () => {
  havok = await loadHavokForNode();
});
afterEach(() => runtime?.dispose());

function setInput(rt: Runtime, input: Partial<PlayerInput>) {
  rt.world.requireResource(PlayerInputs).set(LOCAL_PLAYER, {
    move: { x: 0, y: 0 },
    jump: false,
    sprint: false,
    yaw: 0,
    ...input,
  });
}

function boot(): Runtime {
  runtime = createRuntime({ renderer: createHeadlessRenderer(), havok, world: genesis });
  return runtime;
}

const findByName = (rt: Runtime, value: string) =>
  rt.world.query(Name).find((e) => rt.world.require(e, Name).value === value)!;

describe("runtime headless (NullEngine + Havok)", () => {
  it("carga genesis, crea mallas y cuerpos físicos", () => {
    const rt = boot();
    // Sin el plugin jump-pads, el dato de la plataforma de salto se conserva como huérfano.
    expect(rt.loadReport.orphaned.map((o) => o.component)).toEqual(["jump-pads:JumpPad"]);
    rt.step(1);
    expect(rt.bridge.nodeCount).toBe(rt.world.query(Name).length - 1); // todo menos el punto de aparición
    for (const e of rt.world.query(PhysicsBody)) expect(rt.physics.hasBody(e)).toBe(true);
  });

  it("simula 600 ticks: el personaje aterriza y la caja dinámica cae y se apoya", () => {
    const rt = boot();
    const player = rt.spawnPlayer();
    const crate = findByName(rt, "Caja");
    rt.step(600);

    const p = rt.world.require(player, Transform).position;
    expect(p[1]).toBeGreaterThan(0.8);
    expect(p[1]).toBeLessThan(1.2);
    expect(Math.hypot(p[0], p[2])).toBeLessThan(0.05);
    expect(rt.physics.getCharacter(player)?.checkSupport(1 / 60).supported).toBe(true);

    const c = rt.world.require(crate, Transform).position;
    expect(c[1]).toBeGreaterThan(0.4);
    expect(c[1]).toBeLessThan(0.6);
    expect(rt.scheduler.tickCount).toBe(600);
  });

  it("camina hacia donde mira la vista y corre más rápido", () => {
    const rt = boot();
    const player = rt.spawnPlayer();
    rt.step(60);

    // yaw = π/2 → «adelante» es +X; zona despejada de obstáculos.
    setInput(rt, { move: { x: 0, y: 1 }, yaw: Math.PI / 2 });
    const x0 = rt.world.require(player, Transform).position[0];
    rt.step(60);
    const walked = rt.world.require(player, Transform).position[0] - x0;
    expect(walked).toBeGreaterThan(3.5);
    expect(walked).toBeLessThan(5);

    setInput(rt, { move: { x: 0, y: -1 }, yaw: Math.PI / 2, sprint: true });
    const x1 = rt.world.require(player, Transform).position[0];
    rt.step(60);
    expect(x1 - rt.world.require(player, Transform).position[0]).toBeGreaterThan(walked * 1.5);
  });

  it("salta y vuelve al suelo", () => {
    const rt = boot();
    const player = rt.spawnPlayer();
    rt.step(60);
    const ground = rt.world.require(player, Transform).position[1];

    setInput(rt, { jump: true });
    rt.step(2);
    setInput(rt, {});
    let peak = ground;
    for (let i = 0; i < 90; i++) {
      rt.step(1);
      peak = Math.max(peak, rt.world.require(player, Transform).position[1]);
    }
    expect(peak - ground).toBeGreaterThan(1.2);
    // Tras aterrizar queda apoyado dentro del margen de contacto del controlador (< 10 cm).
    expect(Math.abs(rt.world.require(player, Transform).position[1] - ground)).toBeLessThan(0.1);
    expect(rt.physics.getCharacter(player)?.checkSupport(1 / 60).supported).toBe(true);
  });

  it("choca con el bloque de referencia y se desliza por su cara sin atravesarlo", () => {
    const rt = boot();
    const player = rt.spawnPlayer();
    rt.step(30);
    // El bloque (2×2×2) está en (6, 1, 8): caminar en línea recta hacia su centro.
    setInput(rt, { move: { x: 0, y: 1 }, yaw: Math.atan2(6, 8) });
    let minDistance = Infinity;
    for (let i = 0; i < 240; i++) {
      rt.step(1);
      const p = rt.world.require(player, Transform).position;
      minDistance = Math.min(minDistance, Math.hypot(p[0] - 6, p[2] - 8));
    }
    // Distancia mínima centro-cara del bloque (1) + radio de la cápsula (0,4), con tolerancia.
    expect(minDistance).toBeGreaterThan(1.3);
    expect(minDistance).toBeLessThan(2);
  });

  it("devuelve al punto de aparición si cae por debajo de killZ", () => {
    const rt = boot();
    const player = rt.spawnPlayer();
    rt.step(1);
    rt.physics.getCharacter(player)!.setPosition([150, -10, 150]);
    rt.step(240);
    const p = rt.world.require(player, Transform).position;
    expect(Math.hypot(p[0], p[2])).toBeLessThan(1);
    expect(p[1]).toBeGreaterThan(0.5);
  });

  it("guardar no incluye al jugador y conserva el mundo", () => {
    const rt = boot();
    rt.spawnPlayer();
    rt.step(10);
    const saved = rt.save();
    expect(saved.entities.length).toBe(genesis.entities.length);
    expect(saved.id).toBe("genesis");
  });

  it("addVelocity lanza a un personaje apoyado y a un cuerpo dinámico", () => {
    const rt = boot();
    const player = rt.spawnPlayer();
    const crate = findByName(rt, "Caja");
    rt.step(300);
    expect(rt.physics.getCharacter(player)?.checkSupport(1 / 60).supported).toBe(true);
    const y0 = rt.world.require(player, Transform).position[1];
    const c0 = rt.world.require(crate, Transform).position[1];

    expect(rt.addVelocity(player, [0, 12, 0])).toBe(true);
    expect(rt.addVelocity(crate, [0, 8, 0])).toBe(true);
    let peak = y0;
    let cratePeak = c0;
    for (let i = 0; i < 90; i++) {
      rt.step(1);
      peak = Math.max(peak, rt.world.require(player, Transform).position[1]);
      cratePeak = Math.max(cratePeak, rt.world.require(crate, Transform).position[1]);
    }
    // v²/2g: 12 m/s → ~7,3 m; un salto normal (6 m/s) se queda en ~1,8 m.
    expect(peak - y0).toBeGreaterThan(6);
    expect(cratePeak - c0).toBeGreaterThan(2.5);
  });

  it("addVelocity y applyImpulse no afectan a cuerpos estáticos ni a entidades sin física", () => {
    const rt = boot();
    rt.step(1);
    expect(rt.addVelocity(findByName(rt, "Bloque de referencia"), [0, 5, 0])).toBe(false);
    expect(rt.applyImpulse(findByName(rt, "Suelo"), [0, 5, 0])).toBe(false);
    expect(rt.addVelocity(9999, [0, 5, 0])).toBe(false);
  });

  it("renderiza anillos (toroide) y les crea cuerpo de malla", () => {
    const rt = boot();
    const ring = rt.world.create();
    rt.world.add(ring, Transform, { position: [0, 3, 10], rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] });
    rt.world.add(ring, Renderable, { shape: { kind: "torus", diameter: 4, thickness: 0.3 } });
    rt.world.add(ring, PhysicsBody, { motion: "static", shape: "mesh", mass: 0 });
    rt.step(1);
    const node = rt.bridge.getNode(ring)!;
    expect(node).toBeDefined();
    const size = node.getHierarchyBoundingVectors();
    // De pie (girado 90° en X): 4 m de ancho y de alto, 0,3 m de fondo.
    expect(size.max.x - size.min.x).toBeCloseTo(4, 1);
    expect(size.max.y - size.min.y).toBeCloseTo(4, 1);
    expect(size.max.z - size.min.z).toBeCloseTo(0.3, 1);
    expect(rt.physics.hasBody(ring)).toBe(true);
  });
});
