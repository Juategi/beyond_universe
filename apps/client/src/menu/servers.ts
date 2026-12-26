import { originSchema, PROTOCOL_VERSION, type ServerInfo } from "@universe/protocol";
import { isCompatible, UNIVERSE_VERSION } from "@universe/shared";

export function addressOf(value: string) {
  let raw = value.trim();
  if (raw.startsWith("U-")) raw = atob(raw.slice(2));
  if (!raw.includes("://")) raw = (location.protocol === "https:" ? "https://" : "http://") + raw;
  const url = new URL(raw);
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password)
    throw new Error("Indica solo la dirección y el puerto.");
  return originSchema.parse(url.origin);
}
export function compatible(info: ServerInfo) {
  return info.protocolVersion === PROTOCOL_VERSION && isCompatible(info.universeVersion, UNIVERSE_VERSION);
}

const manifests = import.meta.glob<{ id: string; version: string; permissions: string[] }>(
  ["../../../../plugins/*/plugin.json", "../../../../gamemodes/*/plugin.json"],
  { eager: true, import: "default" },
);
const hashes = import.meta.glob<{ integrity: string }>(
  ["../../../../plugins/*/dist/meta.json", "../../../../gamemodes/*/dist/meta.json"],
  { eager: true, import: "default" },
);

export function known(plugin: ServerInfo["lock"][number]) {
  return Object.entries(manifests).some(
    ([path, m]) =>
      m.id === plugin.id &&
      m.version === plugin.version &&
      hashes[path.replace("plugin.json", "dist/meta.json")]?.integrity === plugin.integrity &&
      JSON.stringify(m.permissions ?? []) === JSON.stringify(plugin.permissions),
  );
}
export function badge(info: ServerInfo) {
  return !info.modified && info.universeVersion === UNIVERSE_VERSION && info.lock.every(known)
    ? "Plugins oficiales"
    : "Modificado";
}
