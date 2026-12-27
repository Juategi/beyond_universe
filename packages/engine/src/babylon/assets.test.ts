import { describe, expect, it } from "vitest";
import { createHeadlessRenderer } from "../renderer.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { AssetLoader, isAllowedAssetUrl } from "./assets.js";

describe("isAllowedAssetUrl", () => {
  it("allows relative paths and data:", () => {
    expect(isAllowedAssetUrl("models/tree.glb")).toBe(true);
    expect(isAllowedAssetUrl("data:model/gltf+json;base64,AAAA")).toBe(true);
  });

  it("blocks absolute URLs, root paths and escapes", () => {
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

// Minimal glTF: a triangle with an embedded buffer.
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
  it("also rejects relative and embedded models in networked play", () => {
    const r = createHeadlessRenderer();
    const loader = new AssetLoader(r.scene, { allowModels: false });
    for (const url of ["model.glb", triangleGltf()]) expect(() => loader.resolve(url)).toThrow(/disabled/);
    r.dispose();
  });
  it("instantiates a glTF model under the entity node", async () => {
    const r = createHeadlessRenderer();
    const loader = new AssetLoader(r.scene);
    const parent = new TransformNode("e1", r.scene);
    await loader.instantiate(triangleGltf(), parent);
    expect(parent.getChildMeshes().length).toBeGreaterThan(0);
    loader.dispose();
    r.dispose();
  });

  it("rejects disallowed URLs before making any request", async () => {
    const r = createHeadlessRenderer();
    const loader = new AssetLoader(r.scene);
    await expect(
      loader.instantiate("https://evil.example/x.glb", new TransformNode("e", r.scene)),
    ).rejects.toThrow(/not allowed/);
    r.dispose();
  });
});
