import { describe, expect, it } from "vitest";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight.js";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { createCoreRegistry, Renderable } from "../components/core.js";
import { World } from "../ecs/world.js";
import { createHeadlessRenderer } from "../renderer.js";
import { worldSettingsSchema } from "../world-format/document.js";
import { AssetLoader } from "./assets.js";
import { setupEnvironment } from "./environment.js";
import { RenderBridge } from "./render-bridge.js";

describe("visual environment", () => {
  it("skips the panorama, fog and shadows on the server and disposes of the lights", () => {
    const renderer = createHeadlessRenderer();
    const settings = worldSettingsSchema.parse({
      skyColor: "#113366",
      sunIntensity: 0.33,
      ambientIntensity: 0.52,
    });
    const env = setupEnvironment(renderer, settings, "high", true);
    const { scene } = renderer;
    expect(scene.clearColor.toHexString()).toBe("#113366FF");
    expect(scene.getLightByName("sun")?.intensity).toBe(0.33);
    expect(scene.getLightByName("ambient")?.intensity).toBe(0.52);
    expect(scene.fogMode).toBe(0);
    expect(scene.meshes).toHaveLength(0);
    expect(env.shadows).toBeUndefined();
    env.dispose();
    expect(scene.lights).toHaveLength(0);
    renderer.dispose();
  });

  it.each(["off", "medium", "high"] as const)(
    "configures the %s shadow map independently of the sky",
    (quality) => {
      const renderer = createHeadlessRenderer();
      // The map configuration is tested with the null engine, without drawing or creating a canvas.
      const env = setupEnvironment(
        { ...renderer, backend: "webgl" },
        worldSettingsSchema.parse({}),
        quality,
        false,
      );
      expect(env.shadows?.getShadowMap()?.getSize().width).toBe(
        quality === "high" ? 2048 : quality === "medium" ? 1024 : undefined,
      );
      expect(renderer.scene.meshes).toHaveLength(0);
      env.dispose();
      renderer.dispose();
    },
  );

  it("only visible opaque objects cast shadows, and replaced or deleted ones are removed", () => {
    const renderer = createHeadlessRenderer();
    const { scene } = renderer;
    const sun = new DirectionalLight("test", Vector3.Down(), scene);
    const shadows = new ShadowGenerator(512, sun);
    const world = new World(createCoreRegistry());
    const bridge = new RenderBridge(world, scene, new AssetLoader(scene), shadows);
    const box = world.create();
    const shape = { kind: "box" } as const;
    const casters = () => shadows.getShadowMap()?.renderList;
    world.add(box, Renderable, { shape });
    expect(casters()).toHaveLength(1);
    expect(casters()?.[0]?.receiveShadows).toBe(true);
    world.add(box, Renderable, { shape, material: { opacity: 0.5 } });
    expect(casters()).toHaveLength(0);
    world.add(box, Renderable, { shape, material: { style: "wireframe" } });
    expect(casters()).toHaveLength(0);
    world.add(box, Renderable, { shape, visible: false });
    expect(casters()).toHaveLength(0);
    world.add(box, Renderable, { shape });
    expect(casters()).toHaveLength(1);
    world.destroy(box);
    expect(casters()).toHaveLength(0);
    bridge.dispose();
    shadows.dispose();
    renderer.dispose();
  });
});
