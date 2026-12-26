import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPulls, pullSummary, pullText } from "./pulls.js";

afterEach(() => vi.unstubAllGlobals());

const item = (number: number, extra: object = {}) => ({
  number,
  title: "Propuesta " + number,
  body: "## En pocas palabras\n\nAñade **lluvia**.",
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

describe("Resumen de una pull request", () => {
  it("usa «En pocas palabras» aunque no sea la primera sección y limpia el formato", () => {
    const body =
      "Hola.\r\n\r\n## En pocas palabras\r\n<!-- instrucciones -->\r\nAñade **lluvia** y\r\n[charcos](https://example.com).\r\n\r\nOtro párrafo.\r\n## Cómo probarlo\r\nMira arriba.";
    expect(pullSummary(body)).toBe("Añade lluvia y charcos.");
  });
  it("sin esa sección toma el primer párrafo, y corta los textos largos por palabras", () => {
    expect(pullSummary("# Título\n\nPrimer párrafo.\n\nSegundo.")).toBe("Primer párrafo.");
    const long = pullSummary("palabra ".repeat(100));
    expect(long.length).toBeLessThanOrEqual(281);
    expect(long).toMatch(/palabra…$/);
    expect(pullSummary("")).toBe("");
  });
  it("retira comentarios sin cerrar e imágenes y responde pronto con texto hostil", () => {
    expect(pullText("Antes ![foto](https://example.com/a.png) después <!-- oculto")).toBe("Antes  después");
    const started = performance.now();
    pullSummary("![".repeat(40000));
    pullSummary("<!-".repeat(40000));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("Lectura de GitHub", () => {
  it("omite los borradores, resume la CI de la revisión actual y recorre las páginas", async () => {
    const many = Array.from({ length: 100 }, (_, i) => item(i + 10));
    const get = github(
      [item(1), item(2), item(3), item(4), item(5, { draft: true, body: null }), ...many],
      [
        run("sha1", 7, "completed", "success"),
        run("sha1", 7, "completed", "failure"), // ejecución anterior del mismo workflow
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
    expect(pulls[0]).toMatchObject({ number: 1, author: "ana", summary: "Añade lluvia.", revision: "sha1" });
    expect(get).toHaveBeenCalledTimes(3);
    expect(get.mock.calls[0]![1]?.headers).not.toHaveProperty("Authorization");
  });
  it("sigue mostrando propuestas si falla la CI y avisa si falla la lista", async () => {
    const get = github([item(1, { user: null, body: null })], null);
    expect(await loadPulls("clave")).toMatchObject([{ author: "ghost", summary: "", checks: null }]);
    expect(get.mock.calls[0]![1]?.headers).toHaveProperty("Authorization", "Bearer clave");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }));
    await expect(loadPulls()).rejects.toThrow("403");
  });
});
