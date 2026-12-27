import { it, expect } from "vitest";
import { validatePaths } from "./repository.js";

const target = { category: "system", target: "beacon" } as const;
const file = (path: string) => ({ path, content: "text" });
it("limits writes to the proposed plugin, without install scripts or special paths", () => {
  expect(() => validatePaths(target, [file("plugins/beacon/src/index.ts")])).not.toThrow();
  for (const path of [
    "plugins/other/src/index.ts",
    "plugins/beacon/src/../src/a.ts",
    "plugins/beacon/package.json",
    "plugins/beacon/src/.Git/x.ts",
    "plugins/beacon/src/NUL.ts",
    "plugins/beacon/src/a:b.ts",
    "plugins/beacon/src/node_modules/a.ts",
  ]) {
    expect(() => validatePaths(target, [file(path)])).toThrow();
  }
  expect(() =>
    validatePaths(target, [file("plugins/beacon/src/a.ts"), file("plugins/beacon/src/A.ts")]),
  ).toThrow();
});
it("content cannot alter the configuration of the worlds package", () => {
  const content = { category: "content", target: "beacon" } as const;
  expect(() => validatePaths(content, [file("worlds/island.world.json")])).not.toThrow();
  expect(() => validatePaths(content, [file("worlds/package.json")])).toThrow();
});
