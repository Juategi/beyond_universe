import { REPOSITORY, type Pull } from "@universe/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SECTIONS, SUMMARY, TITLE } from "../../../../packages/contrib/bin/pull-request.mjs";
import { agentPrompt, castVote, loadBoard, sorted, type BoardItem } from "./board";

afterEach(() => vi.unstubAllGlobals());
const item = (number: number, votes: number, created: number) =>
  ({ number, votes, created }) as unknown as BoardItem;

describe("Prompt para el agente", () => {
  it("incluye la idea sin interpretarla y no deja huecos por rellenar", () => {
    const prompt = agentPrompt("  Que llueva $& y {{REPO}}  ");
    expect(prompt).toContain("\nQue llueva $& y {{REPO}}\n");
    expect(agentPrompt("")).not.toMatch(/\{\{|\}\}/);
    expect(agentPrompt("")).toContain("Pregúntamela");
  });
  it("coincide con el repositorio y con las reglas que comprueba GitHub", () => {
    const prompt = agentPrompt("");
    expect(prompt).toContain("gh repo fork " + REPOSITORY);
    for (const heading of SECTIONS) expect(prompt).toContain("## " + heading);
    expect(prompt).toContain(`entre ${TITLE.min} y ${TITLE.max} caracteres`);
    expect(prompt).toContain(`entre ${SUMMARY.min} y ${SUMMARY.max} caracteres`);
  });
});

describe("Tablón", () => {
  it("ordena por votos y desempata por fecha", () => {
    const pulls = [item(1, 2, 10), item(2, 5, 5), item(3, 2, 20)];
    expect(sorted(pulls, "votes").map((p) => p.number)).toEqual([2, 3, 1]);
    expect(sorted(pulls, "recent").map((p) => p.number)).toEqual([3, 1, 2]);
  });
  it("sin plataforma lee GitHub, no inventa votos y muestra el error del servidor al votar", async () => {
    const pull: Pull = {
      number: 4,
      title: "Lluvia",
      summary: "",
      description: "",
      author: "ana",
      created: 0,
      revision: "a",
      checks: null,
    };
    const get = vi.fn(async (url: string) => {
      if (url.startsWith("/api/")) return Response.json({ message: "Ya no está abierta." }, { status: 404 });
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
    expect(get.mock.calls.length).toBe(calls + 1); // GitHub queda en memoria
    await expect(castVote(4, true)).rejects.toThrow("Ya no está abierta.");
  });
});
