import { z } from "zod";

/** Ajustes del jugador. Se guardan en `localStorage` y se validan al leerlos (pueden venir dañados o de otra versión). */
export const settingsSchema = z.object({
  /** `auto`: WebGPU si el navegador lo ofrece, si no WebGL2. */
  renderer: z.enum(["auto", "webgl"]).default("auto"),
  /** Fracción de la resolución de pantalla con la que se dibuja (menos = más rápido). */
  resolution: z.union([z.literal(1), z.literal(0.75), z.literal(0.5)]).default(1),
  shadows: z.enum(["off", "medium", "high"]).default("high"),
  atmosphere: z.boolean().default(true),
  showStats: z.boolean().default(true),
  /** Multiplica la velocidad de giro de la cámara con el ratón. */
  cameraSensitivity: z.number().min(0.25).max(3).default(1),
  invertY: z.boolean().default(false),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

const KEY = "universe.settings";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const defaultStorage = (): StorageLike | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/**
 * Lee los ajustes. Un valor no válido se cambia por el de serie sin perder el resto.
 */
export function loadSettings(storage: StorageLike | null = defaultStorage()): Settings {
  let raw: unknown;
  try {
    raw = JSON.parse(storage?.getItem(KEY) ?? "{}");
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (typeof raw !== "object" || raw === null) return { ...DEFAULT_SETTINGS };
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const [key, field] of Object.entries(settingsSchema.shape)) {
    const parsed = field.safeParse((raw as Record<string, unknown>)[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  return out as Settings;
}

export function saveSettings(settings: Settings, storage: StorageLike | null = defaultStorage()): void {
  storage?.setItem(KEY, JSON.stringify(settingsSchema.parse(settings)));
}

export function resetSettings(storage: StorageLike | null = defaultStorage()): Settings {
  storage?.removeItem(KEY);
  return { ...DEFAULT_SETTINGS };
}
