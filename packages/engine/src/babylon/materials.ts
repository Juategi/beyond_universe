import { FresnelParameters } from "@babylonjs/core/Materials/fresnelParameters.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import type { Material } from "@babylonjs/core/Materials/material.js";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import type { Scene } from "@babylonjs/core/scene.js";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture.js";
import { Texture } from "@babylonjs/core/Materials/Textures/texture.js";
import { GridMaterial } from "@babylonjs/materials/grid/gridMaterial.js";
import type { z } from "zod";
import type { materialSchema, Shape } from "../components/core.js";

type MaterialData = z.infer<typeof materialSchema>;

/** Crea y reutiliza materiales a partir de los datos de `Renderable.material`. */
export class MaterialCache {
  readonly #cache = new Map<string, Material>();

  readonly #textures = new Map<string, DynamicTexture>();

  constructor(
    private readonly scene: Scene,
    private readonly graphical = false,
  ) {}

  #texture(name: string, draw: (ctx: CanvasRenderingContext2D) => void) {
    let texture = this.#textures.get(name);
    if (!texture) {
      texture = new DynamicTexture(name, 512, this.scene, true);
      draw(texture.getContext() as CanvasRenderingContext2D);
      texture.anisotropicFilteringLevel = 8;
      texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
      texture.update();
      this.#textures.set(name, texture);
    }
    return texture;
  }

  get(data: MaterialData, kind: Shape["kind"]): Material {
    const key = `${kind}|${data.style}|${data.color}|${data.opacity}`;
    let material = this.#cache.get(key);
    if (!material) {
      material = this.#create(key, data, kind);
      this.#cache.set(key, material);
    }
    return material;
  }

  #create(key: string, data: MaterialData, kind: Shape["kind"]): Material {
    const color = Color3.FromHexString(data.color);
    if (data.style === "grid" && (kind !== "box" || !this.graphical)) {
      const grid = new GridMaterial(`mat:${key}`, this.scene);
      grid.mainColor = new Color3(0.05, 0.06, 0.09);
      grid.lineColor = color;
      grid.gridRatio = 1;
      grid.majorUnitFrequency = 8;
      grid.minorUnitVisibility = 0.35;
      grid.opacity = 0.98 * data.opacity;
      return grid;
    }
    const material = new StandardMaterial(`mat:${key}`, this.scene);
    material.diffuseColor = color;
    material.specularColor = new Color3(0.32, 0.36, 0.44);
    material.specularPower = 48;
    if (kind === "box" && this.graphical) {
      if (data.style === "grid") {
        material.diffuseColor = new Color3(0.28, 0.36, 0.5);
        material.diffuseTexture = this.#texture("tiles", drawTiles);
        material.useEmissiveAsIllumination = true;
        material.emissiveFresnelParameters = new FresnelParameters({
          leftColor: color.scale(0.65),
          rightColor: color,
        });
        material.emissiveTexture = this.#texture("lines", drawGrid);
        material.specularPower = 24;
        material.specularColor = new Color3(0.4, 0.35, 0.31);
      } else if (data.style === "standard") {
        material.diffuseTexture = this.#texture("panel", drawPanel);
      }
    }
    if (kind !== "box" && data.style === "standard" && this.graphical) {
      // Reflejo coloreado en el contorno de las superficies curvas.
      material.emissiveColor = color;
      material.emissiveFresnelParameters = new FresnelParameters({
        leftColor: new Color3(0.57, 0.68, 0.8),
        rightColor: Color3.White().scale(kind === "torus" ? 0.53 : 0.08),
        power: 0.45,
      });
      if (kind === "cylinder") material.diffuseTexture = this.#texture("rotor", drawRotor);
    }
    material.alpha = data.opacity;
    if (data.style === "wireframe") {
      material.wireframe = true;
      material.emissiveColor = color.scale(0.6);
      material.disableLighting = true;
    }
    return material;
  }

  dispose(): void {
    for (const m of this.#cache.values()) m.dispose();
    this.#cache.clear();
    for (const texture of this.#textures.values()) texture.dispose();
    this.#textures.clear();
  }
}

// Un mosaico de cuatro metros. Separamos el relieve pintado de la luz de la retícula.
function drawTiles(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#29313d";
  ctx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 128) {
    for (let y = 0; y < 512; y += 128) {
      const surface = ctx.createLinearGradient(x, y, x + 55, y + 128);
      surface.addColorStop(0, "#c2ccd9");
      surface.addColorStop(1, "#929cae");
      ctx.fillStyle = surface;
      ctx.fillRect(x + 1, y + 1, 126, 126);
      ctx.fillStyle = "#e0e6f4";
      ctx.fillRect(x + 1, y + 1, 126, 1);
    }
  }
}

function drawGrid(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "#868686";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 512, 512);
  for (let x = 0; x <= 512; x += 128) {
    for (let y = 0; y <= 512; y += 128) {
      ctx.fillStyle = x % 512 === 0 || y % 512 === 0 ? "#eef" : "#888";
      ctx.fillRect(x - 8, y - 1.5, 16, 3);
      ctx.fillRect(x - 1.5, y - 8, 3, 16);
    }
  }
}

function drawPanel(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#64718a";
  ctx.fillRect(0, 0, 512, 512);
  const surface = ctx.createLinearGradient(0, 0, 124, 512);
  surface.addColorStop(0, "#c4ccdb");
  surface.addColorStop(1, "#fff");
  ctx.fillStyle = surface;
  ctx.beginPath();
  ctx.roundRect(5, 5, 502, 502, 26);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#929bae";
  ctx.beginPath();
  ctx.roundRect(27, 27, 458, 458, 12);
  ctx.stroke();
  ctx.fillStyle = "#586077";
  for (const x of [18, 494])
    for (const y of [18, 494]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  for (let i = 0; i < 5; i++) ctx.fillRect(52 + i * 15, 55, 8, 24);
}

function drawRotor(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#373d49";
  ctx.fillRect(0, 0, 512, 512);
  ctx.translate(256, 256);
  for (const [radius, thickness, color] of [
    [230, 17, "#fff"],
    [192, 4, "#fff"],
    [90, 176, "#ccd2da"],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#222939";
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.fillRect(-6, 218, 12, 24);
  }
}
