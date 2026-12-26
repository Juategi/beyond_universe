import circuitoSeed from "@universe/worlds/circuito.world.json";
import genesisSeed from "@universe/worlds/genesis.world.json";
import { parseWorldDocument } from "@universe/engine/storage";

/** Mundo semilla que viene con el universo. Se puede jugar tal cual o usar como plantilla de un mundo nuevo. */
export interface WorldTemplate {
  id: string;
  name: string;
  description: string;
  seed: unknown;
}

export const TEMPLATES: WorldTemplate[] = [
  {
    id: "genesis",
    name: "Genesis",
    description: "Modo libre: explora, edita y prueba plugins sin objetivos.",
    seed: genesisSeed,
  },
  {
    id: "circuito",
    name: "Circuito",
    description: "Carrera checkpoint-race: pasa por los anillos en orden contra el cronómetro.",
    seed: circuitoSeed,
  },
];

const seeds = import.meta.glob("../../../../worlds/*.world.json", { eager: true, import: "default" });
for (const [path, input] of Object.entries(seeds)) {
  const seed = parseWorldDocument(input);
  if (!path.endsWith("/" + seed.id + ".world.json"))
    throw new Error("El id del mundo no coincide con su archivo.");
  if (!TEMPLATES.some((t) => t.id === seed.id))
    TEMPLATES.push({ id: seed.id, name: seed.name, description: seed.description, seed });
}
