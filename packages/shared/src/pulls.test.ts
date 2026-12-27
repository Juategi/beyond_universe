import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPulls, pullSummary, pullText } from "./pulls.js";

afterEach(() => vi.unstubAllGlobals());

const item = (number: number, extra: object = {}) => ({
  number,
  title: "Proposal " + number,
  body: "## In a few words\n\nAdds **rain**.",
  draft: false,
  created_at: "2026-12-26T10:00:00Z",
  user: { login: "ana" },
  head: { sha: "sha" + number },
  ...extra,
});
const run = (sha: string, workflow_id: number, status: string, conclusion: string | null) => ({
  workflow_id,
  head_sha: sha,
  status,
  conclusion,
});
function github(pulls: object[], runs: object[] | null) {
  const get = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.includes("/actions/runs"))
      return runs ? Response.json({ workflow_runs: runs }) : new Response(null, { status: 403 });
    const page = Number(new URL(url).searchParams.get("page"));
    return Response.json(pulls.slice((page - 1) * 100, page * 100));
  });
  vi.stubGlobal("fetch", get);
  return get;
}

describe("Pull request summary", () => {
  it("uses “In a few words” even if it is not the first section and cleans up the formatting", () => {
    const body =
      "Hello.\r\n\r\n## In a few words\r\n<!-- instructions -->\r\nAdds **rain** and\r\n[puddles](https://example.com).\r\n\r\nAnother paragraph.\r\n## How to try it\r\nLook up.";
    expect(pullSummary(body)).toBe("Adds rain and puddles.");
  });
  it("without that section it takes the first paragraph, and cuts long texts at word boundaries", () => {
    expect(pullSummary("# Title\n\nFirst paragraph.\n\nSecond.")).toBe("First paragraph.");
    const long = pullSummary("word ".repeat(100));
    expect(long.length).toBeLessThanOrEqual(281);
    expect(long).toMatch(/word…$/);
    expect(pullSummary("")).toBe("");
  });
  it("removes unclosed comments and images and responds quickly to hostile text", () => {
    expect(pullText("Before ![photo](https://example.com/a.png) after <!-- hidden")).toBe("Before  after");
    const started = performance.now();
    pullSummary("![".repeat(40000));
    pullSummary("<!-".repeat(40000));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("Reading from GitHub", () => {
  it("skips drafts, summarizes the CI of the current revision and goes through the pages", async () => {
    const many = Array.from({ length: 100 }, (_, i) => item(i + 10));
    const get = github(
      [item(1), item(2), item(3), item(4), item(5, { draft: true, body: null }), ...many],
      [
        run("sha1", 7, "completed", "success"),
        run("sha1", 7, "completed", "failure"), // earlier run of the same workflow
        run("sha1", 8, "completed", "success"),
        run("sha2", 7, "completed", "success"),
        run("sha2", 8, "completed", "failure"),
        run("sha3", 7, "in_progress", null),
        run("sha4", 7, "completed", "action_required"),
      ],
    );
    const pulls = await loadPulls();
    expect(pulls).toHaveLength(104);
    expect(pulls.slice(0, 4).map((p) => p.checks)).toEqual(["passed", "failed", "running", null]);
    expect(pulls[0]).toMatchObject({ number: 1, author: "ana", summary: "Adds rain.", revision: "sha1" });
    expect(get).toHaveBeenCalledTimes(3);
    expect(get.mock.calls[0]![1]?.headers).not.toHaveProperty("Authorization");
  });
  it("still shows proposals if the CI fails and reports it if the list fails", async () => {
    const get = github([item(1, { user: null, body: null })], null);
    expect(await loadPulls("key")).toMatchObject([{ author: "ghost", summary: "", checks: null }]);
    expect(get.mock.calls[0]![1]?.headers).toHaveProperty("Authorization", "Bearer key");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }));
    await expect(loadPulls()).rejects.toThrow("403");
  });
});
