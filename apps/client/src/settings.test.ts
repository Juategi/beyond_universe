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

describe("ajustes", () => {
  it("sin nada guardado devuelve los valores de serie", () => {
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

  it("guarda y vuelve a leer", () => {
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

  it("cambia solo los valores no válidos por los de serie", () => {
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

  it("aguanta datos dañados", () => {
    expect(loadSettings(memoryStorage({ "universe.settings": "{roto" }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memoryStorage({ "universe.settings": "42" }))).toEqual(DEFAULT_SETTINGS);
  });

  it("no guarda valores fuera de rango", () => {
    expect(() => saveSettings({ ...DEFAULT_SETTINGS, cameraSensitivity: 10 }, memoryStorage())).toThrow();
  });

  it("restablecer borra lo guardado", () => {
    const storage = memoryStorage();
    saveSettings({ ...DEFAULT_SETTINGS, showStats: false }, storage);
    expect(resetSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(storage.data.size).toBe(0);
  });
});
