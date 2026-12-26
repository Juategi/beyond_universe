import { originSchema } from "@universe/protocol";

export { asset, home, isLocal } from "./local.js";
export function platformOrigin(value: string | undefined) {
  if (!value) return;
  const origin = originSchema.parse(value);
  if (!origin.startsWith("https:") && !["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
    throw new Error("UNIVERSE_PLATFORM requiere HTTPS fuera del equipo.");
  return origin;
}
