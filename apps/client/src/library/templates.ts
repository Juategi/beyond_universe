import circuitSeed from "@universe/worlds/circuit.world.json";
import genesisSeed from "@universe/worlds/genesis.world.json";
import { parseWorldDocument } from "@universe/engine/storage";

/** Seed world that ships with the universe. It can be played as is or used as the template of a new world. */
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
    description: "Free mode: explore, edit and test plugins with no goals.",
    seed: genesisSeed,
  },
  {
    id: "circuit",
    name: "Circuit",
    description: "checkpoint-race: go through the rings in order against the clock.",
    seed: circuitSeed,
  },
];

const seeds = import.meta.glob("../../../../worlds/*.world.json", { eager: true, import: "default" });
for (const [path, input] of Object.entries(seeds)) {
  const seed = parseWorldDocument(input);
  if (!path.endsWith("/" + seed.id + ".world.json")) throw new Error("The world id does not match its file.");
  if (!TEMPLATES.some((t) => t.id === seed.id))
    TEMPLATES.push({ id: seed.id, name: seed.name, description: seed.description, seed });
}
