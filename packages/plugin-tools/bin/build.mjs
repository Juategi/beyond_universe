// Construcción de plugins. JavaScript sin compilar a propósito: así el CLI funciona aunque el
// monorepo aún no esté construido (pnpm enlaza el binario al instalar).
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { pluginManifestSchema } from "@universe/plugin-sdk";

/** Los únicos módulos que un plugin puede importar; el sandbox se los proporciona. */
export const ALLOWED_MODULES = ["@universe/plugin-sdk", "zod"];
export const MAX_BUNDLE_BYTES = 512 * 1024;

export class PluginBuildError extends Error {}

/** Huella `sha256-<base64>`, la misma que calcula el host antes de ejecutar el código. */
export function integrityOf(code) {
  return `sha256-${createHash("sha256").update(code, "utf8").digest("base64")}`;
}

/**
 * Construye el plugin de `dir`: valida `plugin.json`, empaqueta `src/index.ts` en CommonJS (sin más
 * dependencias que el SDK) y escribe el bundle y `dist/meta.json` con su huella de integridad.
 * @param {string} dir
 * @returns {Promise<{ manifest: import("@universe/plugin-sdk").PluginManifest, outFile: string, bytes: number, integrity: string }>}
 */
export async function buildPlugin(dir) {
  let raw;
  try {
    raw = JSON.parse(await readFile(path.join(dir, "plugin.json"), "utf8"));
  } catch (err) {
    throw new PluginBuildError(`No se pudo leer plugin.json: ${err.message}`);
  }
  const parsed = pluginManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(raíz)"}: ${i.message}`);
    throw new PluginBuildError(`plugin.json no es válido:\n${issues.join("\n")}`);
  }
  const manifest = parsed.data;
  const folder = path.basename(path.resolve(dir));
  if (folder !== manifest.id)
    throw new PluginBuildError(`La carpeta (${folder}) debe llamarse como el id del plugin (${manifest.id})`);

  let result;
  try {
    result = await build({
      entryPoints: [path.join(dir, "src/index.ts")],
      bundle: true,
      format: "cjs",
      platform: "neutral",
      mainFields: ["module", "main"],
      target: "es2022",
      external: ALLOWED_MODULES,
      write: false,
      logLevel: "silent",
      legalComments: "none",
    });
  } catch (err) {
    const messages = (err.errors ?? []).map(
      (e) => `  - ${e.text}${e.location ? ` (${e.location.file}:${e.location.line})` : ""}`,
    );
    throw new PluginBuildError(
      `No se pudo empaquetar el plugin. Un plugin solo puede importar ${ALLOWED_MODULES.join(" y ")} y su propio código:\n${messages.join("\n") || err.message}`,
    );
  }
  const code = result.outputFiles[0].text;
  for (const match of code.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)) {
    if (!ALLOWED_MODULES.includes(match[1]))
      throw new PluginBuildError(`El plugin importa «${match[1]}», que no está permitido`);
  }
  const bytes = Buffer.byteLength(code, "utf8");
  if (bytes > MAX_BUNDLE_BYTES)
    throw new PluginBuildError(`El bundle ocupa ${bytes} bytes; el máximo es ${MAX_BUNDLE_BYTES}`);

  const outFile = path.join(dir, manifest.entry);
  const integrity = integrityOf(code);
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, code);
  await writeFile(
    path.join(path.dirname(outFile), "meta.json"),
    `${JSON.stringify({ id: manifest.id, version: manifest.version, integrity, bytes }, null, 2)}\n`,
  );
  return { manifest, outFile, bytes, integrity };
}
