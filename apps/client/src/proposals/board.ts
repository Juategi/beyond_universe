import { ballot, loadPulls, pullBoard, REPOSITORY, type Pull, type PullBoard } from "@universe/shared";
import { z } from "zod";
import template from "./agent-prompt.md?raw";

/** `online` tells whether the platform, which stores the votes, responds. GitHub can be read without it. */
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
/** GitHub limits anonymous reads. This avoids repeating them when opening and closing the board. */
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

/** Complete instructions for the agent. Without an idea, the agent asks before starting. */
export function agentPrompt(idea: string) {
  const text =
    idea.trim() ||
    "Ask me about it before you start, because I have not told you yet. If I do not have one, suggest three small ones.";
  return template
    .trim()
    .replaceAll("{{REPO}}", REPOSITORY)
    .replaceAll("{{FOLDER}}", REPOSITORY.split("/")[1]!)
    .replace("{{IDEA}}", () => text);
}
