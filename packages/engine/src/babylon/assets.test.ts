import { describe, expect, it } from "vitest";
import { createHeadlessRenderer } from "../renderer.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { AssetLoader, isAllowedAssetUrl } from "./assets.js";

describe("isAllowedAssetUrl", () => {
  it("permite rutas relativas y data:", () => {
    expect(isAllowedAssetUrl("models/arbol.glb")).toBe(true);
    expect(isAllowedAssetUrl("data:model/gltf+json;base64,AAAA")).toBe(true);
  });

  it("bloquea URLs absolutas, rutas raíz y escapes", () => {
    for (const url of [
      "https://evil.example/x.glb",
      "//evil.example/x.glb",
      "/etc/x.glb",
      "../x.glb",
      "a/../../x.glb",
      "javascript:alert(1)",
      "a\\b.glb",
    ]) {
      expect(isAllowedAssetUrl(url), url).toBe(false);
    }
  });
});

// glTF mínimo: un triángulo con el buffer embebido.
function triangleGltf(): string {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const buffer = Buffer.from(positions.buffer).toString("base64");
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "tri" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${buffer}` }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
    ],
  };
  return `data:model/gltf+json;base64,${Buffer.from(JSON.stringify(gltf)).toString("base64")}`;
}

describe("AssetLoader", () => {
  it("en red rechaza también modelos relativos y embebidos", () => {
    const r = createHeadlessRenderer();
    const loader = new AssetLoader(r.scene, { allowModels: false });
    for (const url of ["modelo.glb", triangleGltf()])
      expect(() => loader.resolve(url)).toThrow(/desactivados/);
    r.dispose();
  });
  it("instancia un modelo glTF bajo el nodo de la entidad", async () => {
    const r = createHeadlessRenderer();
    const loader = new AssetLoader(r.scene);
    const parent = new TransformNode("e1", r.scene);
    await loader.instantiate(triangleGltf(), parent);
    expect(parent.getChildMeshes().length).toBeGreaterThan(0);
    loader.dispose();
    r.dispose();
  });

  it("rechaza URLs no permitidas antes de hacer ninguna petición", async () => {
    const r = createHeadlessRenderer();
    const loader = new AssetLoader(r.scene);
    await expect(
      loader.instantiate("https://evil.example/x.glb", new TransformNode("e", r.scene)),
    ).rejects.toThrow(/no permitida/);
    r.dispose();
  });
});
