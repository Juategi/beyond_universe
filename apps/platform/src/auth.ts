import { originSchema } from "@universe/protocol";
import cookie from "@fastify/cookie";
import type { scopes } from "@universe/shared";
import { newToken, steamId } from "@universe/shared";
import { sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { rows, type Database } from "./database.js";
import { Problem } from "./governance.js";
import { hash, identity, publicKey, secret, signingKey, Steam } from "./steam.js";
import { randomUUID } from "node:crypto";

export type Actor = { user: string; since: number; agent: string | null; scopes: z.infer<typeof scopes>[] };
export function settings() {
  const origin = new URL(process.env.CLIENT_ORIGIN ?? "http://localhost:5173").origin;
  const steam = new Steam(process.env.STEAM_SIMULATOR_ID, process.env.STEAM_API_KEY);
  if (process.env.NODE_ENV === "production" && !origin.startsWith("https://"))
    throw new Error("CLIENT_ORIGIN requiere HTTPS.");
  if (steam.simulated && !["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
    throw new Error("El simulador solo funciona en local.");
  return {
    origin,
    steam,
    now: Date.now,
    maintainers: z.array(steamId).parse(process.env.MAINTAINERS?.split(",") ?? []),
    key: signingKey(),
  };
}
export type Settings = ReturnType<typeof settings>;
export async function lookup(db: Database, req: FastifyRequest, now: number) {
  const auth = req.headers.authorization;
  if (auth !== undefined) {
    const token = /^Bearer (ua_[\w-]{43})$/.exec(auth)?.[1];
    if (!token) throw new Problem(401, "Token incorrecto.");
    const [actor] = await rows<Actor>(
      db,
      sql`select steam_id as "user",0 as since,id as agent,scopes from agent_tokens where hash=${hash(token)} and not revoked and expires>${now}`,
    );
    if (!actor) throw new Problem(401, "Token no válido o caducado.");
    return actor;
  }
  const session = req.cookies.universe;
  if (!session) return null;
  const [actor] = await rows<Actor>(
    db,
    sql`select a.steam_id as "user",least(a.steam_created,a.first_seen)::float8 as since,null as agent,'[]'::jsonb as scopes
    from sessions s join accounts a using(steam_id) where hash=${hash(session)} and expires>${now}`,
  );
  return actor ?? null;
}
export function requireActor(actor: Actor | null, scope?: z.infer<typeof scopes>) {
  if (!actor) throw new Problem(401, "Necesitas iniciar sesión con Steam.");
  if (actor.agent && (!scope || !actor.scopes.includes(scope)))
    throw new Problem(403, "Operación no autorizada para este agente.");
  return actor;
}

export async function authRoutes(app: FastifyInstance, db: Database, cfg: Settings) {
  await app.register(cookie);
  const { steam, origin, now, key } = cfg;
  const opts = {
    path: "/api",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: origin.startsWith("https://"),
  };
  const callback = (state: string) => origin + "/api/steam/callback?state=" + state;
  app.addHook("onRequest", async (req, reply) => {
    reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      ((req.headers.origin && req.headers.origin !== origin) ||
        (!req.headers.authorization && req.headers["x-universe"] !== "1"))
    )
      throw new Problem(403, "Origen o cabecera de sesión incorrectos.");
  });
  app.get("/api/steam", async (_req, reply) => {
    const state = secret();
    await db.execute(sql`delete from challenges where expires<=${now()}`);
    await db.execute(sql`insert into challenges values (${hash(state)},${now() + 300000})`);
    return reply
      .setCookie("challenge", state, { ...opts, maxAge: 300 })
      .redirect(steam.login(callback(state)));
  });
  app.get("/api/steam/callback", async (req, reply) => {
    const query = z.record(z.string(), z.string()).parse(req.query);
    const state = query.state;
    if (
      !state ||
      state !== req.cookies.challenge ||
      !(
        await rows(
          db,
          sql`delete from challenges where hash=${hash(state)} and expires>${now()} returning hash`,
        )
      ).length
    )
      throw new Problem(401, "La solicitud de Steam ha caducado.");
    const { id, created } = await steam.verify(query, callback(state), now());
    const token = secret();
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`insert into accounts values (${id},${now()},${created}) on conflict(steam_id) do update set steam_created=coalesce(excluded.steam_created,accounts.steam_created)`,
      );
      await tx.execute(
        sql`delete from sessions where expires<=${now()} or hash=${hash(req.cookies.universe ?? "")}`,
      );
      await tx.execute(sql`insert into sessions values(${hash(token)},${id},${now() + 86400000})`);
    });
    return reply
      .clearCookie("challenge", opts)
      .setCookie("universe", token, { ...opts, maxAge: 86400 })
      .redirect(origin + "/?community");
  });
  app.post("/api/logout", async (req, reply) => {
    requireActor(await lookup(db, req, now()));
    await db.execute(sql`delete from sessions where hash=${hash(req.cookies.universe ?? "")}`);
    return reply.clearCookie("universe", opts).code(204).send();
  });
  app.get("/api/session", async (req) => {
    const actor = await lookup(db, req, now());
    return { steamId: actor && !actor.agent ? actor.user : null, simulated: !!steam.simulated };
  });
  app.get("/api/key", async () => ({ publicKey: publicKey(key) }));
  app.post("/api/identity", async (req) => ({
    token: identity(
      key,
      requireActor(await lookup(db, req, now())).user,
      now(),
      z.object({ server: originSchema.optional() }).parse(req.body ?? {}).server,
    ),
  }));
  app.post(
    "/api/tokens",
    { schema: { body: z.toJSONSchema(newToken, { target: "draft-7" }) } },
    async (req) => {
      const actor = requireActor(await lookup(db, req, now()));
      const token = "ua_" + secret();
      const data = newToken.parse(req.body);
      await db.execute(
        sql`insert into agent_tokens(id,hash,steam_id,name,scopes,expires) values (${randomUUID()},${hash(token)},${actor.user},${data.name},${JSON.stringify(data.scopes)},${now() + 30 * 86400000})`,
      );
      return { token };
    },
  );
  app.delete("/api/tokens/:id", async (req, reply) => {
    const actor = requireActor(await lookup(db, req, now()));
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    await db.execute(sql`update agent_tokens set revoked=true where id=${id} and steam_id=${actor.user}`);
    return reply.code(204).send();
  });
}
