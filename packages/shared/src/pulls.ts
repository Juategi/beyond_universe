import { z } from "zod";
import { steamId } from "./community.js";

/** GitHub repository whose open pull requests are the game's proposals. */
export const REPOSITORY = "Juategi/beyond_universe";
export const pullUrl = (number: number) => `https://github.com/${REPOSITORY}/pull/${number}`;

export const pull = z.object({
  number: z.int().positive(),
  title: z.string(),
  /** One or two sentences to decide the vote without opening the description. */
  summary: z.string(),
  description: z.string(),
  author: z.string(),
  created: z.number(),
  /** Current commit of the branch. Tells which votes belong to an earlier version. */
  revision: z.string(),
  /** `null` if GitHub has no result, for example while it waits for a maintainer's approval. */
  checks: z.enum(["passed", "failed", "running"]).nullable(),
});
export type Pull = z.infer<typeof pull>;

export const ballot = z.object({
  votes: z.int().nonnegative(),
  /** Votes cast before the proposal's latest change. */
  outdated: z.int().nonnegative(),
  mine: z.boolean(),
});
export const pullBoard = z.object({
  steamId: steamId.nullable(),
  simulated: z.boolean(),
  /** Time from which an account that has not reached the minimum age can vote. */
  votesFrom: z.number().nullable(),
  pulls: z.array(pull.extend(ballot.shape)),
});
export type PullBoard = z.infer<typeof pullBoard>;
export const pullVote = z.strictObject({ voted: z.boolean() });

const MAX_BODY = 20000;
const MAX_SUMMARY = 280;
const heading = /^#{1,6}\s/;

/** Removes what cannot be shown as text. The limits prevent slow expressions with hostile text. */
export function pullText(body: string) {
  return body
    .slice(0, MAX_BODY)
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,500}\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** First paragraph of "In a few words" or, if the section is missing, of the description. */
export function pullSummary(body: string) {
  const lines = pullText(body).split("\n");
  const section = lines.findIndex((line) => /^#{1,6}\s+in a few words/i.test(line));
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

/** Summarizes the latest run of each workflow. GitHub returns them from newest to oldest. */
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
 * Reads the open proposals to main from GitHub's public API. Works without credentials, with 60 requests
 * per hour and IP address. The token is optional and only raises that limit.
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
    if (!res.ok) throw new Error("GitHub responded with " + res.status);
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
    // The board is still useful without the CI result.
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
