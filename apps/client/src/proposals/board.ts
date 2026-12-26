import { ballot, loadPulls, pullBoard, REPOSITORY, type Pull, type PullBoard } from "@universe/shared";
import { z } from "zod";
import template from "./agent-prompt.md?raw";

/** `online` indica si responde la plataforma, que guarda los votos. GitHub se puede leer sin ella. */
export type Board = PullBoard & { online: boolean };
export type BoardItem = Board["pulls"][number];
export type Order = "votes" | "recent";

async function request(path: string, payload?: unknown): Promise<unknown> {
  const res = await fetch("/api/" + path, {
    headers: { "X-Universe": "1", ...(payload ? { "Content-Type": "application/json" } : {}) },
    ...(payload ? { method: "POST", body: JSON.stringify(payload) } : {}),
  });
  if (res.status === 204) return;
  const data: unknown = await res.json();
  if (!res.ok) throw new Error(z.object({ message: z.string() }).parse(data).message);
  return data;
}

let direct: { pulls: Pull[]; expires: number } | undefined;
/** GitHub limita las lecturas anónimas. Se evita repetirlas al abrir y cerrar el tablón. */
async function fromGitHub() {
  if (!direct || Date.now() >= direct.expires)
    direct = { pulls: await loadPulls(), expires: Date.now() + 120_000 };
  return direct.pulls;
}

export async function loadBoard(): Promise<Board> {
  try {
    return { ...pullBoard.parse(await request("pulls")), online: true };
  } catch {
    const pulls = await fromGitHub();
    return {
      online: false,
      steamId: null,
      simulated: false,
      votesFrom: null,
      pulls: pulls.map((p) => ({ ...p, votes: 0, outdated: 0, mine: false })),
    };
  }
}

export const castVote = async (number: number, voted: boolean) =>
  ballot.parse(await request(`pulls/${number}/vote`, { voted }));
export const logout = () => request("logout", {});

export const sorted = (pulls: BoardItem[], order: Order) =>
  [...pulls].sort((a, b) => (order === "votes" ? b.votes - a.votes : 0) || b.created - a.created);

/** Instrucciones completas para el agente. Sin idea, el agente pregunta antes de empezar. */
export function agentPrompt(idea: string) {
  const text =
    idea.trim() ||
    "Todavía no te la he contado. Pregúntamela antes de empezar y, si no tengo ninguna, sugiéreme tres pequeñas.";
  return template
    .trim()
    .replaceAll("{{REPO}}", REPOSITORY)
    .replaceAll("{{FOLDER}}", REPOSITORY.split("/")[1]!)
    .replace("{{IDEA}}", () => text);
}
