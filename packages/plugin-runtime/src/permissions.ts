import type { Capability, PluginManifest } from "@universe/plugin-sdk";

/** Capabilities that only certain kinds of plugin can request. */
const RESTRICTED: Partial<Record<Capability, ReadonlyArray<PluginManifest["kind"]>>> = {
  "world.write:any": ["gamemode"],
};

export interface PermissionDecision {
  granted: Capability[];
  denied: { capability: Capability; reason: string }[];
}

/**
 * Decides which capabilities in the manifest are granted.
 * `allowed` is the set the operator or the user accepts for this plugin (by default, all it requests).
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
        reason: `Only available for plugins of kind: ${kinds.join(", ")}`,
      });
    } else if (!allowed.has(capability)) {
      decision.denied.push({ capability, reason: "Not accepted by the user or operator" });
    } else {
      decision.granted.push(capability);
    }
  }
  return decision;
}
