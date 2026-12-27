import { REPOSITORY, type Pull } from "@universe/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SECTIONS, SUMMARY, TITLE } from "../../../../packages/contrib/bin/pull-request.mjs";
import { agentPrompt, castVote, loadBoard, sorted, type BoardItem } from "./board";

afterEach(() => vi.unstubAllGlobals());
const item = (number: number, votes: number, created: number) =>
  ({ number, votes, created }) as unknown as BoardItem;

describe("Prompt for the agent", () => {
  it("includes the idea without interpreting it and leaves no gaps to fill", () => {
    const prompt = agentPrompt("  Make it rain $& and {{REPO}}  ");
    expect(prompt).toContain("\nMake it rain $& and {{REPO}}\n");
    expect(agentPrompt("")).not.toMatch(/\{\{|\}\}/);
    expect(agentPrompt("")).toContain("Ask me");
  });
  it("matches the repository and the rules that GitHub checks", () => {
    const prompt = agentPrompt("");
    expect(prompt).toContain("gh repo fork " + REPOSITORY);
    for (const heading of SECTIONS) expect(prompt).toContain("## " + heading);
    expect(prompt).toContain(`between ${TITLE.min} and ${TITLE.max} characters`);
    expect(prompt).toContain(`between ${SUMMARY.min} and ${SUMMARY.max} characters`);
  });
});

describe("Board", () => {
  it("sorts by votes and breaks ties by date", () => {
    const pulls = [item(1, 2, 10), item(2, 5, 5), item(3, 2, 20)];
    expect(sorted(pulls, "votes").map((p) => p.number)).toEqual([2, 3, 1]);
    expect(sorted(pulls, "recent").map((p) => p.number)).toEqual([3, 1, 2]);
  });
  it("without the platform it reads GitHub, makes up no votes and shows the server error when voting", async () => {
    const pull: Pull = {
      number: 4,
      title: "Rain",
      summary: "",
      description: "",
      author: "ana",
      created: 0,
      revision: "a",
      checks: null,
    };
    const get = vi.fn(async (url: string) => {
      if (url.startsWith("/api/"))
        return Response.json({ message: "It is no longer open." }, { status: 404 });
      if (url.includes("/actions/")) return Response.json({ workflow_runs: [] });
      return Response.json([
        {
          number: pull.number,
          title: pull.title,
          body: null,
          created_at: "1970-01-01T00:00:00Z",
          user: { login: pull.author },
          head: { sha: pull.revision },
        },
      ]);
    });
    vi.stubGlobal("fetch", get);
    expect(await loadBoard()).toEqual({
      online: false,
      steamId: null,
      simulated: false,
      votesFrom: null,
      pulls: [{ ...pull, votes: 0, outdated: 0, mine: false }],
    });
    const calls = get.mock.calls.length;
    await loadBoard();
    expect(get.mock.calls.length).toBe(calls + 1); // GitHub stays in memory
    await expect(castVote(4, true)).rejects.toThrow("It is no longer open.");
  });
});
