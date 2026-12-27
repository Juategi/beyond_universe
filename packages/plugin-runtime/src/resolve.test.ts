import { describe, expect, it } from "vitest";
import { manifest } from "./__tests__/helpers.js";
import { computeIntegrity, resolvePlugins, satisfiesEngine } from "./resolve.js";

const entry = (id: string, version: string, engine = "^0.1.0") => ({
  manifest: manifest(id, { version, engine }),
  code: "",
});

describe("plugin lockfile resolution", () => {
  it("loads exact versions and updates within the compatible range", () => {
    const r = resolvePlugins(
      { aa: "1.0.0", bb: "1.2.0", cc: "1.0.0", dd: "1.0.0" },
      [entry("aa", "1.0.0"), entry("bb", "1.3.1"), entry("cc", "2.0.0")],
      "0.1.0",
    );
    expect(r.load.map((s) => s.manifest.id)).toEqual(["aa", "bb"]);
    expect(r.lock).toEqual({ aa: "1.0.0", bb: "1.3.1", cc: "1.0.0", dd: "1.0.0" });
    expect(r.issues.map((i) => [i.id, i.level])).toEqual([
      ["bb", "info"],
      ["cc", "warning"],
      ["dd", "warning"],
    ]);
  });

  it("does not downgrade or load plugins for another engine", () => {
    const r = resolvePlugins(
      { aa: "1.4.0", bb: "1.0.0" },
      [entry("aa", "1.2.0"), entry("bb", "1.0.0", "^0.2.0")],
      "0.1.0",
    );
    expect(r.load).toEqual([]);
  });

  it("interprets engine version ranges", () => {
    expect(satisfiesEngine("^0.1.0", "0.1.4")).toBe(true);
    expect(satisfiesEngine("^0.1.2", "0.1.1")).toBe(false);
    expect(satisfiesEngine("^0.1.0", "0.2.0")).toBe(false);
    expect(satisfiesEngine("^1.0.0", "1.9.0")).toBe(true);
    expect(satisfiesEngine("~1.2.0", "1.3.0")).toBe(false);
    expect(satisfiesEngine("0.1.0", "0.1.0")).toBe(true);
    expect(satisfiesEngine(">=0.1.0", "0.1.0")).toBe(false);
  });

  it("computes the sha256 hash in base64", async () => {
    expect(await computeIntegrity("")).toBe("sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=");
  });
});
