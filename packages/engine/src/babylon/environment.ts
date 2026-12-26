import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera.js";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight.js";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight.js";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator.js";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { Scene } from "@babylonjs/core/scene.js";
import type { Renderer } from "../renderer.js";
import type { WorldSettings } from "../world-format/document.js";
import { createSky } from "./sky.js";

export type ShadowQuality = "off" | "medium" | "high";

const span = 48;

/** Ajusta el centro del mapa a su rejilla en el plano de la luz para evitar vibración al caminar. */
function followCamera(scene: Scene, sun: DirectionalLight, resolution: number) {
  const forward = sun.direction;
  const right = Vector3.Cross(Vector3.Up(), forward).normalize();
  const up = Vector3.Cross(forward, right);
  const step = span / resolution;
  const snap = (n: number) => Math.round(n / step) * step;
  return scene.onBeforeRenderObservable.add(() => {
    if (!(scene.activeCamera instanceof ArcRotateCamera)) return;
    const target = scene.activeCamera.target;
    forward.scaleToRef(Vector3.Dot(target, forward) - 60, sun.position);
    right.scaleAndAddToRef(snap(Vector3.Dot(target, right)), sun.position);
    up.scaleAndAddToRef(snap(Vector3.Dot(target, up)), sun.position);
  });
}

export function setupEnvironment(
  renderer: Renderer,
  settings: WorldSettings,
  quality: ShadowQuality,
  atmosphere: boolean,
) {
  const { scene } = renderer;
  const sky = Color3.FromHexString(settings.skyColor);
  scene.clearColor = new Color4(sky.r, sky.g, sky.b, 1);
  const hemi = new HemisphericLight("ambient", new Vector3(-0.7, 0.7, -0.8), scene);
  hemi.intensity = settings.ambientIntensity;
  hemi.diffuse = new Color3(0.78, 0.85, 1);
  hemi.specular = Color3.Black();
  hemi.groundColor = new Color3(0.11, 0.14, 0.25);

  const sun = new DirectionalLight("sun", new Vector3(-0.55, -0.78, -1).normalize(), scene);
  sun.intensity = settings.sunIntensity;
  sun.diffuse = new Color3(1, 0.84, 0.68);
  sun.specular = new Color3(1, 0.79, 0.6);

  const rim = new DirectionalLight("rim", new Vector3(1, -0.08, 0.2).normalize(), scene);
  rim.intensity = settings.ambientIntensity * 0.48;
  rim.diffuse = new Color3(0.54, 0.89, 1);
  rim.specular = new Color3(0.5, 0.95, 1);

  const graphical = renderer.backend !== "null";
  const dome = graphical && atmosphere ? createSky(scene, sky) : undefined;
  if (dome) {
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.018;
    scene.fogColor = Color3.Lerp(sky, Color3.FromHexString("#91aacf"), 0.86);
  }

  const size = quality === "high" ? 2048 : 1024;
  const shadows =
    graphical && quality !== "off" && settings.sunIntensity > 0 ? new ShadowGenerator(size, sun) : undefined;
  if (shadows) {
    sun.shadowFrustumSize = span;
    sun.shadowMinZ = 1;
    sun.shadowMaxZ = 120;
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality =
      quality === "high" ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_MEDIUM;
    shadows.bias = 0.00045;
    shadows.forceBackFacesOnly = true;
    shadows.normalBias = 0.012;
    shadows.frustumEdgeFalloff = 0.14;
  }
  const observer = shadows && followCamera(scene, sun, size);
  return {
    shadows,
    dispose() {
      observer?.remove();
      shadows?.dispose();
      dome?.dispose(false, true);
      if (dome) scene.fogMode = Scene.FOGMODE_NONE;
      rim.dispose();
      sun.dispose();
      hemi.dispose();
    },
  };
}
