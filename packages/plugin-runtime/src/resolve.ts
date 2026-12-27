import { isCompatible, parseVersion } from "@universe/shared";
import type { PluginManifest } from "@universe/plugin-sdk";

/** Plugin available for loading: validated manifest and already built code (`dist/index.js`). */
export interface PluginSource {
  manifest: PluginManifest;
  code: string;
  /** `sha256-<base64>` hash of the code. If given, the host refuses to run different code. */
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
  /** Resulting lockfile (exact versions) to save with the world. */
  lock: Record<string, string>;
}

/** Does the engine version satisfy the manifest's range? Supports `X.Y.Z`, `^X.Y.Z` and `~X.Y.Z`. */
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
 * Decides which plugins to load for a world from its lockfile (the document's `plugins`) and the
 * available catalog. A plugin that is not loaded does not break the world: its components become orphans.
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
        message: `Not available: its data is kept unused.`,
      });
      continue;
    }
    if (!satisfiesEngine(source.manifest.engine, engineVersion)) {
      result.lock[id] = locked;
      result.issues.push({
        id,
        level: "warning",
        message: `Needs engine ${source.manifest.engine} (this is ${engineVersion}).`,
      });
      continue;
    }
    if (available === locked) {
      result.load.push(source);
      result.lock[id] = locked;
    } else if (isUpgrade(locked, available)) {
      result.load.push(source);
      result.lock[id] = available;
      result.issues.push({ id, level: "info", message: `Updated from ${locked} to ${available}.` });
    } else {
      result.lock[id] = locked;
      result.issues.push({
        id,
        level: "warning",
        message: `The world uses version ${locked} and the available one is ${available}, which is not compatible.`,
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

/** `sha256-<base64>` hash of a text (Web Crypto: browser and Node). */
export async function computeIntegrity(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return `sha256-${btoa(binary)}`;
}
