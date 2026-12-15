import { describe, expect, it } from "vitest";
import { pluginManifestSchema } from "./index.js";

const base = { id: "jump-pads", version: "1.0.0", kind: "system", engine: "^0.1.0", entry: "dist/index.js" };

describe("pluginManifestSchema", () => {
  it("acepta un manifiesto mínimo y aplica límites por defecto", () => {
    const m = pluginManifestSchema.parse(base);
    expect(m.permissions).toEqual([]);
    expect(m.limits.tickBudgetMs).toBe(2);
    expect(m.runsOn).toEqual(["client", "server"]);
  });

  it("rechaza capacidades desconocidas", () => {
    expect(pluginManifestSchema.safeParse({ ...base, permissions: ["fs.write"] }).success).toBe(false);
  });

  it("rechaza ids con mayúsculas o rutas de entrada no .js", () => {
    expect(pluginManifestSchema.safeParse({ ...base, id: "JumpPads" }).success).toBe(false);
    expect(pluginManifestSchema.safeParse({ ...base, entry: "index.ts" }).success).toBe(false);
  });

  it("solo admite componentes en el espacio de nombres del plugin", () => {
    expect(pluginManifestSchema.safeParse({ ...base, components: ["jump-pads:JumpPad"] }).success).toBe(true);
    expect(pluginManifestSchema.safeParse({ ...base, components: ["core:Transform"] }).success).toBe(false);
    expect(pluginManifestSchema.safeParse({ ...base, components: ["schemas/JumpPad.json"] }).success).toBe(
      false,
    );
  });
});
