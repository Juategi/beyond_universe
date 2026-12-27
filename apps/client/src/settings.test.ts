import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, resetSettings, saveSettings } from "./settings";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

describe("settings", () => {
  it("with nothing saved, returns the defaults", () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({
      renderer: "auto",
      resolution: 1,
      shadows: "high",
      atmosphere: true,
      showStats: true,
      cameraSensitivity: 1,
      invertY: false,
    });
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("saves and reads back", () => {
    const storage = memoryStorage();
    const changed = {
      ...DEFAULT_SETTINGS,
      renderer: "webgl" as const,
      shadows: "medium" as const,
      atmosphere: false,
      cameraSensitivity: 2,
      invertY: true,
    };
    saveSettings(changed, storage);
    expect(loadSettings(storage)).toEqual(changed);
  });

  it("replaces only the invalid values with the defaults", () => {
    const storage = memoryStorage({
      "universe.settings": JSON.stringify({
        renderer: "vulkan",
        shadows: "ultra",
        atmosphere: 0,
        resolution: 0.5,
        cameraSensitivity: 99,
      }),
    });
    expect(loadSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, resolution: 0.5 });
  });

  it("survives damaged data", () => {
    expect(loadSettings(memoryStorage({ "universe.settings": "{broken" }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memoryStorage({ "universe.settings": "42" }))).toEqual(DEFAULT_SETTINGS);
  });

  it("does not save out-of-range values", () => {
    expect(() => saveSettings({ ...DEFAULT_SETTINGS, cameraSensitivity: 10 }, memoryStorage())).toThrow();
  });

  it("reset deletes what was saved", () => {
    const storage = memoryStorage();
    saveSettings({ ...DEFAULT_SETTINGS, showStats: false }, storage);
    expect(resetSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(storage.data.size).toBe(0);
  });
});
