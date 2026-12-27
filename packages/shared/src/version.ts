/** Version of the official universe (`main` branch). Bumped on every release. */
export const UNIVERSE_VERSION = "0.1.0";

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/;

export function parseVersion(version: string): SemVer {
  const match = SEMVER_RE.exec(version.trim());
  if (!match) throw new Error(`Invalid version: "${version}"`);
  const [, major, minor, patch] = match;
  return { major: Number(major), minor: Number(minor), patch: Number(patch) };
}

/**
 * Two versions are compatible if they share the "stable" part of semver:
 * the major from 1.0.0 on, or major+minor while we are in 0.x.
 */
export function isCompatible(a: string, b: string): boolean {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va.major !== vb.major) return false;
  return va.major > 0 || va.minor === vb.minor;
}
