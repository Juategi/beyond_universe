import { describe, expect, it } from "vitest";
import { pluginManifestSchema } from "./index.js";

const base = { id: "jump-pads", version: "1.0.0", kind: "system", engine: "^0.1.0", entry: "dist/index.js" };

describe("pluginManifestSchema", () => {
  it("accepts a minimal manifest and applies default limits", () => {
    const m = pluginManifestSchema.parse(base);
    expect(m.permissions).toEqual([]);
    expect(m.limits.tickBudgetMs).toBe(2);
    expect(m.runsOn).toEqual(["client", "server"]);
  });

  it("rejects unknown capabilities", () => {
    expect(pluginManifestSchema.safeParse({ ...base, permissions: ["fs.write"] }).success).toBe(false);
  });

  it("rejects ids with uppercase letters or entry paths that are not .js", () => {
    expect(pluginManifestSchema.safeParse({ ...base, id: "JumpPads" }).success).toBe(false);
    expect(pluginManifestSchema.safeParse({ ...base, entry: "index.ts" }).success).toBe(false);
  });

  it("only allows components in the plugin's namespace", () => {
    expect(pluginManifestSchema.safeParse({ ...base, components: ["jump-pads:JumpPad"] }).success).toBe(true);
    expect(pluginManifestSchema.safeParse({ ...base, components: ["core:Transform"] }).success).toBe(false);
    expect(pluginManifestSchema.safeParse({ ...base, components: ["schemas/JumpPad.json"] }).success).toBe(
      false,
    );
  });
});
