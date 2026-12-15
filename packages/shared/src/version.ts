/** Versión del universo oficial (rama `main`). Se incrementa en cada release. */
export const UNIVERSE_VERSION = "0.1.0";

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/;

export function parseVersion(version: string): SemVer {
  const match = SEMVER_RE.exec(version.trim());
  if (!match) throw new Error(`Versión no válida: "${version}"`);
  const [, major, minor, patch] = match;
  return { major: Number(major), minor: Number(minor), patch: Number(patch) };
}

/**
 * Dos versiones son compatibles si comparten la parte «estable» de semver:
 * el major a partir de 1.0.0, o major+minor mientras estemos en 0.x.
 */
export function isCompatible(a: string, b: string): boolean {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va.major !== vb.major) return false;
  return va.major > 0 || va.minor === vb.minor;
}
