import { randomUUID, verify } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import { settings } from "./auth.js";
import { readRules } from "./governance.js";
import { publicKey, Steam } from "./steam.js";
import { testDatabase } from "./test-database.test-helper.js";

const { db, client } = await testDatabase();
const first = "76561198000000001",
  second = "76561198000000002";
let time = Date.now();
const cfg = { ...settings(), now: () => time, steam: new Steam(first), maintainers: [second] };
const temp = await mkdtemp(join(tmpdir(), "governance-"));
const config = join(temp, "test.yaml");
const original = await readFile(new URL("../config/governance.yaml", import.meta.url), "utf8");
const policy = original
  .replace("durationHours: 72", "durationHours: 1")
  .replace("quorum: 10, approval: 0.60", "quorum: 2, approval: 0.5");
const app = await buildApp({ db, cfg, config });
async function login(id: string) {
  vi.spyOn(cfg.steam, "verify").mockResolvedValueOnce({ id, created: time - 365 * 86400000 });
  const start = await app.inject("/api/steam");
  const options = {
    url: start.headers.location!.replace(cfg.origin, ""),
    cookies: { challenge: start.cookies[0]!.value },
  };
  const res = await app.inject(options);
  expect((await app.inject(options)).statusCode).toBe(401);
  return res.cookies.find((c) => c.name === "universe")!.value;
}
let a: string, b: string;
const post = (path: string, session: string, payload?: Record<string, unknown>, token?: string) =>
  app.inject({
    method: "POST",
    url: "/api/" + path,
    headers: { "x-universe": "1", ...(token ? { authorization: "Bearer " + token } : {}) },
    cookies: { universe: session },
    ...(payload ? { payload } : {}),
  });
beforeAll(async () => {
  a = await login(first);
  b = await login(second);
});
afterAll(async () => {
  await app.close();
  await client.close();
  await rm(temp, { recursive: true, force: true });
});

const draft = { title: "Test", description: "A new world", category: "content", target: "island" };
async function ready(kind = "content") {
  await writeFile(config, policy);
  const res = await post("proposals", a, { ...draft, category: kind });
  expect(res.statusCode).toBe(201);
  const { id } = res.json();
  const path = "proposals/" + id;
  expect((await post(path + "/integration", a)).statusCode).toBe(409);
  await db.execute(sql`update proposals set status='preview_ready',revision=${randomUUID()} where id=${id}`);
  return path;
}
async function open() {
  const path = await ready();
  const res = await post(path + "/integration", a);
  expect(res.statusCode).toBe(200);
  expect(res.json().rules.quorum).toBe(2);
  return path;
}
const current = async (path: string) => (await app.inject("/api/" + path)).json();

describe("Governance with Steam", () => {
  it("one vote per SteamID even with two sessions, vote change and exact threshold at closing", async () => {
    const p = await open();
    const other = await login(first);
    expect((await post(p + "/vote", a, { approve: false })).json()).toMatchObject({
      yes: 0,
      no: 1,
      mine: false,
    });
    expect((await post(p + "/vote", other, { approve: true })).json()).toMatchObject({
      yes: 1,
      no: 0,
      mine: true,
    });
    await post(p + "/vote", b, { approve: false });
    expect(await current(p)).toMatchObject({ status: "voting", mine: null });
    time += 3600000;
    expect((await post(p + "/vote", b, { approve: true })).statusCode).toBe(409);
    expect(await current(p)).toMatchObject({ status: "approved", yes: 1, no: 1 });
  });
  it("distinguishes lack of quorum from rejection", async () => {
    const empty = await open(),
      low = await open(),
      rejected = await open();
    await post(low + "/vote", a, { approve: true });
    await post(rejected + "/vote", a, { approve: false });
    await post(rejected + "/vote", b, { approve: false });
    time += 3600000;
    expect((await current(empty)).status).toBe("expired");
    expect((await current(low)).status).toBe("expired");
    expect((await current(rejected)).status).toBe("rejected");
  });
  it("reloads YAML without changing rules already open and forbids changing the vote if configured", async () => {
    const old = await open(),
      p = await ready();
    await writeFile(config, policy.replace("allowVoteChange: true", "allowVoteChange: false"));
    expect((await post(p + "/integration", a)).statusCode).toBe(200);
    for (const path of [old, p])
      expect((await post(path + "/vote", a, { approve: true })).statusCode).toBe(200);
    expect((await post(p + "/vote", a, { approve: false })).statusCode).toBe(409);
    expect((await post(old + "/vote", a, { approve: false })).statusCode).toBe(200);
  });
  it("requires a verifiable account age and uses the first session if the profile is private", async () => {
    const p = await open();
    await db.execute(sql`update accounts set steam_created=null,first_seen=${time} where steam_id=${second}`);
    expect((await post(p + "/vote", b, { approve: true })).statusCode).toBe(403);
    await db.execute(sql`update accounts set first_seen=${time - 7 * 86400000} where steam_id=${second}`);
    expect((await post(p + "/vote", b, { approve: true })).statusCode).toBe(200);
  });
  it("reserves the technical review for another maintainer and the request for the author", async () => {
    const p = await ready("architecture");
    expect((await post(p + "/integration", b)).statusCode).toBe(403);
    expect((await post(p + "/integration", a)).statusCode).toBe(409);
    expect((await post(p + "/review", a)).statusCode).toBe(403);
    expect((await post(p + "/review", b)).statusCode).toBe(200);
    expect((await post(p + "/integration", a)).json()).toMatchObject({
      reviewer: second,
      rules: { quorum: 100, approval: 0.8 },
    });
    expect((await post(p + "/integration", a)).statusCode).toBe(409);
  });
  it("checks the five categories and rejects removing the mandatory review", async () => {
    for (const [kind, quorum] of [
      ["content", 10],
      ["mechanic", 20],
      ["system", 30],
      ["gamemode", 30],
      ["architecture", 100],
    ] as const)
      expect((await readRules(kind)).quorum).toBe(quorum);
    await writeFile(
      config,
      policy.replace("requiresMaintainerReview: true", "requiresMaintainerReview: false"),
    );
    await expect(readRules("architecture", config)).rejects.toThrow();
  });
  it("prevents an agent from voting even with a valid cookie, and separately in PostgreSQL", async () => {
    const p = await open();
    const { token } = (await post("tokens", a, { name: "Robot", scopes: ["proposals:create"] })).json();
    expect((await post("proposals", a, draft, token)).json()).toMatchObject({
      author: first,
      agents: ["Robot"],
    });
    for (const path of [p + "/vote", p + "/integration", "identity", "tokens"])
      expect(
        (
          await post(
            path,
            a,
            path === "tokens"
              ? { name: "X", scopes: ["files:write"] }
              : path.endsWith("vote")
                ? { approve: true }
                : undefined,
            token,
          )
        ).statusCode,
      ).toBe(403);
    await expect(
      db.execute(sql`insert into votes values(${p.split("/")[1]},${first},true)`),
    ).rejects.toThrow();
    const { tokens } = (await app.inject({ url: "/api/community", cookies: { universe: a } })).json();
    await app.inject({
      method: "DELETE",
      url: "/api/tokens/" + tokens[0].id,
      cookies: { universe: a },
      headers: { "x-universe": "1" },
    });
    expect((await post("proposals", a, draft, token)).statusCode).toBe(401);
  });
  it("rejects anonymous users, foreign origins and data outside the schema", async () => {
    expect((await post("proposals", "", draft)).statusCode).toBe(401);
    expect((await post("proposals", a, { ...draft, status: "approved" })).statusCode).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/logout",
          cookies: { universe: a },
          headers: { origin: "https://other.invalid", "x-universe": "1" },
        })
      ).statusCode,
    ).toBe(403);
  });
  it("the operator can revoke their listing and the directory drops expired heartbeats", async () => {
    const { token, id } = (await post("servers/keys", a)).json();
    expect(token).toMatch(/^us_/);
    const info = {
      name: "Race",
      visibility: "public",
      passwordProtected: false,
      players: { online: 2, max: 4 },
      world: "circuit",
      gameMode: "free",
      universeVersion: "0.1.0",
      protocolVersion: "0.1.0",
      modified: false,
      auth: "steam",
      plugins: {},
      lock: [],
      instance: randomUUID(),
    };
    const address = "https://games.example";
    const list = async () => (await app.inject("/api/servers")).json();
    await db.execute(
      sql`update servers set address=${address},info=${JSON.stringify(info)},expires=${time + 60000} where id=${id}`,
    );
    expect(await list()).toEqual([{ address, info }]);
    time += 60001;
    expect(await list()).toEqual([]);
    const remove = async (session: string) =>
      app.inject({
        method: "DELETE",
        url: "/api/servers/keys/" + id,
        cookies: { universe: session },
        headers: { "x-universe": "1" },
      });
    await remove(b);
    expect((await post("servers/heartbeat", a, { active: false, address }, token)).statusCode).toBe(204);
    await remove(a);
    expect((await post("servers/heartbeat", a, { active: false, address }, token)).statusCode).toBe(403);
  });
  it("rejects anonymous publishing and internal destinations", async () => {
    expect((await post("servers/keys", "")).statusCode).toBe(401);
    const { token } = (await post("servers/keys", b)).json();
    expect(
      (await post("servers/heartbeat", b, { active: true, address: "https://127.0.0.1" }, token)).statusCode,
    ).toBe(422);
    expect((await app.inject("/api/servers")).json()).toEqual([]);
  });
  it("signs a five-minute Ed25519 identity and revokes the session on sign-out", async () => {
    const session = await login(first);
    const { token } = (await post("identity", session)).json();
    const [header, data, sig] = token.split(".");
    expect(
      verify(null, Buffer.from(header + "." + data), publicKey(cfg.key), Buffer.from(sig, "base64url")),
    ).toBe(true);
    const claims = JSON.parse(Buffer.from(data, "base64url").toString());
    expect(claims.sub).toBe(first);
    expect(claims.exp - claims.iat).toBe(300);
    expect((await post("logout", session)).statusCode).toBe(204);
    expect((await post("identity", session)).statusCode).toBe(401);
  });
  it("forbids the simulator in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(() => new Steam(first)).toThrow(/production/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("OpenID requires direct confirmation, signed fields and an exact return URL", async () => {
    const steam = new Steam(undefined),
      callback = cfg.origin + "/api/steam/callback?state=test";
    const id = "https://steamcommunity.com/openid/id/" + first;
    const query = {
      "openid.mode": "id_res",
      "openid.op_endpoint": "https://steamcommunity.com/openid/login",
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.claimed_id": id,
      "openid.identity": id,
      "openid.return_to": callback,
      "openid.assoc_handle": "x",
      "openid.response_nonce": new Date(time).toISOString().slice(0, 19) + "Za",
      "openid.signed": "claimed_id,identity,op_endpoint,return_to,response_nonce,assoc_handle",
      "openid.sig": "test",
    };
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("is_valid:false"))
      .mockResolvedValueOnce(new Response("is_valid:true\n"));
    try {
      await expect(steam.verify({ ...query, "openid.signed": "identity" }, callback, time)).rejects.toThrow();
      await expect(steam.verify(query, callback + "x", time)).rejects.toThrow();
      expect(request).not.toHaveBeenCalled();
      await expect(steam.verify(query, callback, time)).rejects.toThrow();
      expect((await steam.verify(query, callback, time)).id).toBe(first);
    } finally {
      request.mockRestore();
    }
  });
});
