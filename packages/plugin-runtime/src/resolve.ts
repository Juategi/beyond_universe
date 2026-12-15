import { isCompatible, parseVersion } from "@universe/shared";
import type { PluginManifest } from "@universe/plugin-sdk";

/** Plugin disponible para cargar: manifiesto validado y código ya construido (`dist/index.js`). */
export interface PluginSource {
  manifest: PluginManifest;
  code: string;
  /** Huella `sha256-<base64>` del código. Si se indica, el host se niega a ejecutar un código distinto. */
  integrity?: string;
}

export interface ResolveIssue {
  id: string;
  level: "info" | "warning";
  message: string;
}

export interface Resolution {
  load: PluginSource[];
  issues: ResolveIssue[];
  /** Lockfile resultante (versiones exactas) para guardar con el mundo. */
  lock: Record<string, string>;
}

/** ¿La versión del motor cumple el rango del manifiesto? Admite `X.Y.Z`, `^X.Y.Z` y `~X.Y.Z`. */
export function satisfiesEngine(range: string, engineVersion: string): boolean {
  const m = /^([~^]?)(\d+\.\d+\.\d+)$/.exec(range.trim());
  if (!m) return false;
  const [, op, base] = m as unknown as [string, string, string];
  const v = parseVersion(engineVersion);
  const b = parseVersion(base);
  const notOlder =
    v.major > b.major ||
    (v.major === b.major && (v.minor > b.minor || (v.minor === b.minor && v.patch >= b.patch)));
  if (op === "") return v.major === b.major && v.minor === b.minor && v.patch === b.patch;
  if (op === "~") return notOlder && v.major === b.major && v.minor === b.minor;
  return notOlder && isCompatible(base, engineVersion);
}

/**
 * Decide qué plugins cargar para un mundo a partir de su lockfile (`plugins` del documento) y del
 * catálogo disponible. Un plugin que no se carga no rompe el mundo: sus componentes quedan como huérfanos.
 */
export function resolvePlugins(
  lock: Readonly<Record<string, string>>,
  catalog: readonly PluginSource[],
  engineVersion: string,
): Resolution {
  const result: Resolution = { load: [], issues: [], lock: {} };
  for (const [id, locked] of Object.entries(lock)) {
    const source = catalog.find((s) => s.manifest.id === id);
    const available = source?.manifest.version;
    if (!source || !available) {
      result.lock[id] = locked;
      result.issues.push({
        id,
        level: "warning",
        message: `No está disponible: sus datos se conservan sin usar.`,
      });
      continue;
    }
    if (!satisfiesEngine(source.manifest.engine, engineVersion)) {
      result.lock[id] = locked;
      result.issues.push({
        id,
        level: "warning",
        message: `Necesita el motor ${source.manifest.engine} (este es ${engineVersion}).`,
      });
      continue;
    }
    if (available === locked) {
      result.load.push(source);
      result.lock[id] = locked;
    } else if (isUpgrade(locked, available)) {
      result.load.push(source);
      result.lock[id] = available;
      result.issues.push({ id, level: "info", message: `Actualizado de ${locked} a ${available}.` });
    } else {
      result.lock[id] = locked;
      result.issues.push({
        id,
        level: "warning",
        message: `El mundo usa la versión ${locked} y hay disponible la ${available}, que no es compatible.`,
      });
    }
  }
  return result;
}

function isUpgrade(from: string, to: string): boolean {
  try {
    if (!isCompatible(from, to)) return false;
    const a = parseVersion(from);
    const b = parseVersion(to);
    return b.minor > a.minor || (b.minor === a.minor && b.patch >= a.patch);
  } catch {
    return false;
  }
}

/** Huella `sha256-<base64>` de un texto (Web Crypto: navegador y Node). */
export async function computeIntegrity(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return `sha256-${btoa(binary)}`;
}
