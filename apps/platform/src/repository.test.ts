import { it, expect } from "vitest";
import { validatePaths } from "./repository.js";

const target = { category: "system", target: "baliza" } as const;
const file = (path: string) => ({ path, content: "texto" });
it("limita la escritura al plugin que se propone, sin scripts de instalación ni rutas especiales", () => {
  expect(() => validatePaths(target, [file("plugins/baliza/src/index.ts")])).not.toThrow();
  for (const path of [
    "plugins/otro/src/index.ts",
    "plugins/baliza/src/../src/a.ts",
    "plugins/baliza/package.json",
    "plugins/baliza/src/.Git/x.ts",
    "plugins/baliza/src/NUL.ts",
    "plugins/baliza/src/a:b.ts",
    "plugins/baliza/src/node_modules/a.ts",
  ]) {
    expect(() => validatePaths(target, [file(path)])).toThrow();
  }
  expect(() =>
    validatePaths(target, [file("plugins/baliza/src/a.ts"), file("plugins/baliza/src/A.ts")]),
  ).toThrow();
});
it("el contenido no puede alterar la configuración del paquete worlds", () => {
  const content = { category: "content", target: "baliza" } as const;
  expect(() => validatePaths(content, [file("worlds/isla.world.json")])).not.toThrow();
  expect(() => validatePaths(content, [file("worlds/package.json")])).toThrow();
});
