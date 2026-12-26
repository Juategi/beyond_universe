import { cp, mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve, basename } from "node:path";
import electron from "electron";

if (process.platform !== "win32" || process.arch !== "x64")
  throw new Error("Este paquete requiere Windows y Node x64.");
const root = resolve(import.meta.dirname, "../..");
const dist = join(root, "dist");
await mkdir(dist, { recursive: true });
const out = await mkdtemp(join(dist, "Universe-win32-x64-"));
await cp(dirname(electron), out, { recursive: true, filter: (f) => basename(f) !== "default_app.asar" });
await rename(join(out, "electron.exe"), join(out, "Universe.exe"));
const app = join(out, "resources/app");
await mkdir(join(app, "apps/desktop/dist"), { recursive: true });
const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
await writeFile(
  join(app, "package.json"),
  JSON.stringify({
    name: "universe",
    productName: "Universe",
    version,
    type: "module",
    main: "apps/desktop/dist/player.js",
  }),
);
for (const file of [
  "apps/desktop/dist/player.js",
  "apps/desktop/dist/local.js",
  "apps/desktop/dist/remote.js",
  "apps/client/dist",
  "apps/client/src/assets/CREDITS.md",
]) {
  await cp(join(root, file), join(app, file), { recursive: true, filter: (f) => !f.endsWith(".map") });
}
console.log("Aplicación disponible en", join(out, "Universe.exe"));
