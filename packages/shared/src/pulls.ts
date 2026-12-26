import { z } from "zod";
import { steamId } from "./community.js";

/** Repositorio de GitHub cuyas pull requests abiertas son las propuestas del juego. */
export const REPOSITORY = "Juategi/beyond_universe";
export const pullUrl = (number: number) => `https://github.com/${REPOSITORY}/pull/${number}`;

export const pull = z.object({
  number: z.int().positive(),
  title: z.string(),
  /** Una o dos frases para decidir el voto sin abrir la descripción. */
  summary: z.string(),
  description: z.string(),
  author: z.string(),
  created: z.number(),
  /** Commit actual de la rama. Permite saber qué votos son de una versión anterior. */
  revision: z.string(),
  /** `null` si GitHub no tiene un resultado, por ejemplo mientras espera la autorización de un mantenedor. */
  checks: z.enum(["passed", "failed", "running"]).nullable(),
});
export type Pull = z.infer<typeof pull>;

export const ballot = z.object({
  votes: z.int().nonnegative(),
  /** Votos emitidos antes del último cambio de la propuesta. */
  outdated: z.int().nonnegative(),
  mine: z.boolean(),
});
export const pullBoard = z.object({
  steamId: steamId.nullable(),
  simulated: z.boolean(),
  /** Momento desde el que podrá votar una cuenta que aún no alcanza la antigüedad mínima. */
  votesFrom: z.number().nullable(),
  pulls: z.array(pull.extend(ballot.shape)),
});
export type PullBoard = z.infer<typeof pullBoard>;
export const pullVote = z.strictObject({ voted: z.boolean() });

const MAX_BODY = 20000;
const MAX_SUMMARY = 280;
const heading = /^#{1,6}\s/;

/** Quita lo que no se puede mostrar como texto. Los límites evitan expresiones lentas con texto hostil. */
export function pullText(body: string) {
  return body
    .slice(0, MAX_BODY)
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,500}\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Primer párrafo de «En pocas palabras» o, si falta la sección, de la descripción. */
export function pullSummary(body: string) {
  const lines = pullText(body).split("\n");
  const section = lines.findIndex((line) => /^#{1,6}\s+en pocas palabras/i.test(line));
  const paragraph: string[] = [];
  for (const line of lines.slice(section + 1)) {
    if (line.trim() && !heading.test(line)) paragraph.push(line);
    else if (paragraph.length) break;
  }
  const text = paragraph
    .join(" ")
    .replace(/\[([^\]\n]{0,300})\]\([^)\n]{0,500}\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > MAX_SUMMARY ? text.slice(0, MAX_SUMMARY).replace(/\s+\S*$/, "") + "…" : text;
}

const githubPulls = z.array(
  z.object({
    number: z.int().positive(),
    title: z.string(),
    body: z.string().nullable(),
    draft: z.boolean().optional(),
    created_at: z.string(),
    user: z.object({ login: z.string() }).nullable(),
    head: z.object({ sha: z.string() }),
  }),
);
const githubRuns = z.object({
  workflow_runs: z.array(
    z.object({
      workflow_id: z.number(),
      head_sha: z.string(),
      status: z.string().nullable(),
      conclusion: z.string().nullable(),
    }),
  ),
});
type Run = z.infer<typeof githubRuns>["workflow_runs"][number];

/** Resume la última ejecución de cada workflow. GitHub las devuelve de la más reciente a la más antigua. */
function checksOf(revision: string, runs: Run[]): Pull["checks"] {
  const latest = new Map<number, Run>();
  for (const run of runs)
    if (run.head_sha === revision && !latest.has(run.workflow_id)) latest.set(run.workflow_id, run);
  const results = [...latest.values()];
  if (results.some((r) => ["failure", "timed_out", "startup_failure"].includes(r.conclusion ?? "")))
    return "failed";
  if (results.some((r) => r.status !== "completed")) return "running";
  return results.length > 0 && results.every((r) => r.conclusion === "success") ? "passed" : null;
}

const PAGE = 100;
const MAX_PAGES = 5;

/**
 * Lee las propuestas abiertas hacia main desde la API pública de GitHub. Funciona sin credenciales, con 60
 * peticiones por hora y dirección IP. El token es opcional y solo amplía ese límite.
 */
export async function loadPulls(token?: string): Promise<Pull[]> {
  async function get(path: string): Promise<unknown> {
    const res = await fetch(`https://api.github.com/repos/${REPOSITORY}/${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("GitHub respondió " + res.status);
    return res.json();
  }
  async function open() {
    const all: z.infer<typeof githubPulls> = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const items = githubPulls.parse(
        await get(`pulls?state=open&base=main&sort=created&direction=desc&per_page=${PAGE}&page=${page}`),
      );
      all.push(...items);
      if (items.length < PAGE) break;
    }
    return all;
  }
  const [items, runs] = await Promise.all([
    open(),
    // Sin el resultado de la CI el tablón sigue siendo útil.
    get(`actions/runs?event=pull_request&per_page=${PAGE}`).then(
      (data) => githubRuns.parse(data).workflow_runs,
      () => [],
    ),
  ]);
  return items
    .filter((p) => !p.draft)
    .map((p) => ({
      number: p.number,
      title: p.title.trim(),
      summary: pullSummary(p.body ?? ""),
      description: pullText(p.body ?? ""),
      author: p.user?.login ?? "ghost",
      created: Date.parse(p.created_at),
      revision: p.head.sha,
      checks: checksOf(p.head.sha, runs),
    }));
}
