import type { Pull } from "@universe/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { buildApp } from "./app.js";
import { settings } from "./auth.js";
import { pullSource } from "./pulls.js";
import { Steam } from "./steam.js";
import { testDatabase } from "./test-database.test-helper.js";

const first = "76561198000000001",
  second = "76561198000000002",
  recent = "76561198000000003";
const DAY = 86400000;
let time = Date.now();
const make = (number: number): Pull => ({
  number,
  title: "Lluvia en el horizonte " + number,
  summary: "Añade lluvia.",
  description: "Añade lluvia.",
  author: "ana",
  created: time,
  revision: "a",
  checks: "passed",
});
let open: Pull[] = [make(1), make(2)];
const { db, client } = await testDatabase();
const cfg = { ...settings(), now: () => time, steam: new Steam(first) };
const app = await buildApp({ db, cfg, pulls: async () => open });

async function login(id: string, created: number | null) {
  vi.spyOn(cfg.steam, "verify").mockResolvedValueOnce({ id, created });
  const start = await app.inject("/api/steam");
  const res = await app.inject({
    url: start.headers.location!.replace(cfg.origin, ""),
    cookies: { challenge: start.cookies[0]!.value },
  });
  return res.cookies.find((c) => c.name === "universe")!.value;
}
let a: string, b: string, c: string;
beforeAll(async () => {
  a = await login(first, time - 365 * DAY);
  b = await login(second, time - 365 * DAY);
  c = await login(recent, null);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
const vote = (number: number | string, session: string, voted: boolean, headers = {}) =>
  app.inject({
    method: "POST",
    url: `/api/pulls/${number}/vote`,
    headers: { "x-universe": "1", ...headers },
    cookies: { universe: session },
    payload: { voted },
  });
const board = async (session?: string) =>
  (await app.inject({ url: "/api/pulls", ...(session ? { cookies: { universe: session } } : {}) })).json();

describe("Votos de las pull requests", () => {
  it("cuenta un voto por persona y propuesta aunque insista o use dos sesiones, y permite retirarlo", async () => {
    const other = await login(first, time - 365 * DAY);
    expect((await vote(1, a, true)).json()).toEqual({ votes: 1, outdated: 0, mine: true });
    await Promise.all([vote(1, a, true), vote(1, other, true)]);
    expect((await vote(1, b, true)).json()).toMatchObject({ votes: 2 });
    expect((await vote(2, a, true)).json()).toMatchObject({ votes: 1 });
    expect(await board()).toMatchObject({ steamId: null, pulls: [{ votes: 2, mine: false }, { votes: 1 }] });
    expect((await vote(1, other, false)).json()).toEqual({ votes: 1, outdated: 0, mine: false });
    expect(await board(b)).toMatchObject({ steamId: second, votesFrom: null, pulls: [{ mine: true }, {}] });
  });

  it("señala los votos de una versión anterior y los renueva al volver a votar", async () => {
    open = [{ ...make(1), revision: "b" }, make(2)];
    expect((await board(b)).pulls[0]).toMatchObject({ votes: 1, outdated: 1, mine: true });
    expect((await vote(1, a, true)).json()).toEqual({ votes: 2, outdated: 1, mine: true });
    expect((await vote(1, b, true)).json()).toEqual({ votes: 2, outdated: 0, mine: true });
  });

  it("rechaza anónimos, agentes, cuentas recientes, propuestas cerradas y peticiones de otro origen", async () => {
    const token = (
      await app.inject({
        method: "POST",
        url: "/api/tokens",
        headers: { "x-universe": "1" },
        cookies: { universe: a },
        payload: { name: "Agente", scopes: ["proposals:create"] },
      })
    ).json().token;
    expect((await vote(1, "", true)).statusCode).toBe(401);
    expect((await vote(1, a, true, { authorization: "Bearer " + token })).statusCode).toBe(403);
    expect((await vote(1, a, true, { origin: "https://example.org" })).statusCode).toBe(403);
    expect((await vote(9, a, true)).statusCode).toBe(404);
    expect((await vote("x", a, true)).statusCode).toBe(400);
    expect((await vote(1, c, true)).statusCode).toBe(403);
    expect((await board(c)).votesFrom).toBe(time + 7 * DAY);
    const session = time;
    time += 7 * DAY;
    // La sesión dura un día. Al volver a entrar se conserva la fecha de la primera.
    c = await login(recent, null);
    expect((await vote(2, c, true)).json()).toMatchObject({ votes: 2 });
    time = session;
  });

  it("la base de datos rechaza un voto sin la persona identificada", async () => {
    await expect(db.execute(sql`insert into pull_votes values (2,${second},'a',${time})`)).rejects.toThrow();
  });
});

describe("Lectura compartida de GitHub", () => {
  it("agrupa las peticiones, conserva la última lista si falla y reintenta al caducar", async () => {
    let now = 0;
    const load = vi.fn(async () => [make(1)]);
    const source = pullSource(() => now, load);
    await Promise.all([source(), source()]);
    expect(load).toHaveBeenCalledTimes(1);
    now += 200_000;
    load.mockRejectedValueOnce(new Error("403"));
    expect(await source()).toHaveLength(1);
    now += 200_000;
    load.mockResolvedValueOnce([]);
    expect(await source()).toEqual([]);
    expect(load).toHaveBeenCalledTimes(3);
  });
  it("sin una lectura previa informa del fallo sin insistir a GitHub", async () => {
    const load = vi.fn(async () => Promise.reject(new Error("403")));
    const source = pullSource(() => 0, load);
    await expect(source()).rejects.toMatchObject({ statusCode: 503 });
    await expect(source()).rejects.toMatchObject({ statusCode: 503 });
    expect(load).toHaveBeenCalledTimes(1);
  });
});
