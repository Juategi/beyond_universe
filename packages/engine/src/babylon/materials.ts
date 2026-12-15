import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import type { Material } from "@babylonjs/core/Materials/material.js";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import type { Scene } from "@babylonjs/core/scene.js";
import { GridMaterial } from "@babylonjs/materials/grid/gridMaterial.js";
import type { z } from "zod";
import type { materialSchema } from "../components/core.js";

type MaterialData = z.infer<typeof materialSchema>;

/** Crea y reutiliza materiales a partir de los datos de `Renderable.material`. */
export class MaterialCache {
  readonly #cache = new Map<string, Material>();

  constructor(private readonly scene: Scene) {}

  get(data: MaterialData): Material {
    const key = `${data.style}|${data.color}|${data.opacity}`;
    let material = this.#cache.get(key);
    if (!material) {
      material = this.#create(key, data);
      this.#cache.set(key, material);
    }
    return material;
  }

  #create(key: string, data: MaterialData): Material {
    const color = Color3.FromHexString(data.color);
    if (data.style === "grid") {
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
    material.specularColor = new Color3(0.08, 0.08, 0.08);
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
  }
}
