import circuitoSeed from "@universe/worlds/circuito.world.json";
import genesisSeed from "@universe/worlds/genesis.world.json";

/** Mundos locales disponibles hasta que llegue el selector de mundos (Fase 5). */
export interface WorldEntry {
  id: string;
  label: string;
  mode: string;
  description: string;
  seed: unknown;
}

export const WORLDS: WorldEntry[] = [
  {
    id: "genesis",
    label: "MODO LIBRE",
    mode: "Genesis",
    description: "Explora, edita y prueba plugins sin objetivos.",
    seed: genesisSeed,
  },
  {
    id: "circuito",
    label: "CARRERA",
    mode: "Circuito · checkpoint-race",
    description: "Pasa por los anillos en orden contra el cronómetro.",
    seed: circuitoSeed,
  },
];
