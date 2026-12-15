import type { Capability, PluginManifest } from "@universe/plugin-sdk";

/** Capacidades que solo pueden pedir ciertos tipos de plugin. */
const RESTRICTED: Partial<Record<Capability, ReadonlyArray<PluginManifest["kind"]>>> = {
  "world.write:any": ["gamemode"],
};

export interface PermissionDecision {
  granted: Capability[];
  denied: { capability: Capability; reason: string }[];
}

/**
 * Decide qué capacidades del manifiesto se conceden.
 * `allowed` es el conjunto que el operador o el usuario aceptan para este plugin (por defecto, todas las que pide).
 */
export function evaluatePermissions(
  manifest: Pick<PluginManifest, "kind" | "permissions">,
  allowed: ReadonlySet<Capability> = new Set(manifest.permissions),
): PermissionDecision {
  const decision: PermissionDecision = { granted: [], denied: [] };
  for (const capability of manifest.permissions) {
    const kinds = RESTRICTED[capability];
    if (kinds && !kinds.includes(manifest.kind)) {
      decision.denied.push({
        capability,
        reason: `Solo disponible para plugins de tipo: ${kinds.join(", ")}`,
      });
    } else if (!allowed.has(capability)) {
      decision.denied.push({ capability, reason: "No aceptada por el usuario u operador" });
    } else {
      decision.granted.push(capability);
    }
  }
  return decision;
}
