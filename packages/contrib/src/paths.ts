import { posix } from "node:path";

export const PROPOSAL_CATEGORIES = ["content", "mechanic", "system", "gamemode", "architecture"] as const;
export type ProposalCategory = (typeof PROPOSAL_CATEGORIES)[number];

export interface PathCheckContext {
  /** Carpeta del plugin o game mode que crea la propuesta (p. ej. "jump-pads"). */
  target?: string;
}

export type PathCheck = { allowed: true } | { allowed: false; reason: string };

function normalize(path: string): string | null {
  if (path.includes("\\") || path.includes("\0")) return null;
  if (posix.isAbsolute(path)) return null;
  const n = posix.normalize(path);
  if (n === ".." || n.startsWith("../") || n === ".") return null;
  return n;
}

const under = (path: string, dir: string) => path.startsWith(`${dir}/`);

/**
 * Decide si una propuesta de cierta categoría puede modificar una ruta del repositorio universo.
 * Las propuestas solo tocan su propia carpeta; los cambios de arquitectura requieren además revisión.
 */
export function checkProposalPath(
  category: ProposalCategory,
  rawPath: string,
  ctx: PathCheckContext = {},
): PathCheck {
  const path = normalize(rawPath);
  if (!path) return { allowed: false, reason: "Ruta no válida o fuera del repositorio" };
  if (path === ".git" || under(path, ".git") || path.split("/").includes(".git")) {
    return { allowed: false, reason: "No se puede modificar .git" };
  }

  const target = ctx.target;
  const needsTarget = category !== "architecture";
  if (needsTarget && (!target || !/^[a-z][a-z0-9-]{1,47}$/.test(target))) {
    return { allowed: false, reason: "La propuesta necesita una carpeta destino válida" };
  }

  switch (category) {
    case "content":
      if (under(path, `plugins/${target}/assets`) || under(path, "worlds")) return { allowed: true };
      break;
    case "mechanic":
    case "system":
      if (under(path, `plugins/${target}`)) return { allowed: true };
      break;
    case "gamemode":
      if (under(path, `gamemodes/${target}`)) return { allowed: true };
      break;
    case "architecture":
      if (under(path, "packages") || under(path, "apps")) return { allowed: true };
      break;
  }
  return { allowed: false, reason: `La categoría "${category}" no puede modificar ${path}` };
}
