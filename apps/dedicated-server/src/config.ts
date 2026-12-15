import { readFile } from "node:fs/promises";
import { serverConfigSchema, type ServerConfig } from "@universe/protocol";
import { parse } from "yaml";

export class ServerConfigError extends Error {}

export function parseServerConfig(text: string): ServerConfig {
  const raw: unknown = parse(text);
  const result = serverConfigSchema.safeParse(raw ?? {});
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(raíz)"}: ${i.message}`)
      .join("\n");
    throw new ServerConfigError(`Configuración no válida:\n${details}`);
  }
  return result.data;
}

export async function loadServerConfig(path: string): Promise<ServerConfig> {
  return parseServerConfig(await readFile(path, "utf8"));
}
