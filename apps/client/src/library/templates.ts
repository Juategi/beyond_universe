import circuitoSeed from "@universe/worlds/circuito.world.json";
import genesisSeed from "@universe/worlds/genesis.world.json";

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
