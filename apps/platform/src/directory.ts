import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { get } from "node:https";
import { lookup as resolve } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { z } from "zod";
import { directorySchema, originSchema, serverInfoSchema } from "@universe/protocol";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { lookup, requireActor, type Settings } from "./auth.js";
import { rows, type Database } from "./database.js";
import { Problem } from "./governance.js";
import { hash, secret } from "./steam.js";

// Una sola resolución. Se fija la IP pública en el socket y se conserva el nombre para TLS.
async function probe(url: URL, local: boolean): Promise<unknown> {
  const signal = AbortSignal.timeout(3500);
  if (
    local &&
    process.env.NODE_ENV !== "production" &&
    url.hostname === "127.0.0.1" &&
    url.protocol === "http:"
  ) {
    const r = await fetch(url, { signal, redirect: "error" });
    if (!r.ok) throw new Error();
    return r.json();
  }
  if (url.protocol !== "https:" || url.port) throw new Error();
  const { address } = await resolve(url.hostname, { family: 4 });
  if (ipaddr.parse(address).range() !== "unicast") throw new Error();
  return new Promise((ok, fail) => {
    get(
      url,
      { signal, agent: false, family: 4, lookup: (_host, _options, cb) => cb(null, address, 4) },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          return fail(new Error());
        }
        let text = "";
        res.setEncoding("utf8");
        res.on("error", fail).on("data", (chunk) => {
          text += chunk;
          if (text.length > 65536) res.destroy(new Error());
        });
        res.on("end", () => {
          try {
            ok(JSON.parse(text));
          } catch (e) {
            fail(e);
          }
        });
      },
    ).on("error", fail);
  });
}

export function directoryRoutes(app: FastifyInstance, db: Database, cfg: Settings) {
  app.get("/api/servers", async () =>
    directorySchema.parse(
      await rows(
        db,
        sql`select address,info from servers where expires>${cfg.now()} order by address limit 500`,
      ),
    ),
  );
  app.get("/api/servers/keys", async (req) => {
    const owner = requireActor(await lookup(db, req, cfg.now())).user;
    return rows(db, sql`select id,address from servers where owner=${owner}`);
  });
  app.post("/api/servers/keys", async (req) => {
    const owner = requireActor(await lookup(db, req, cfg.now())).user;
    const token = "us_" + secret(),
      id = randomUUID();
    await db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from accounts where steam_id=${owner} for update`);
      if ((await rows(tx, sql`select 1 from servers where owner=${owner}`)).length >= 5)
        throw new Problem(409, "Límite de cinco servidores por cuenta.");
      await tx.execute(sql`insert into servers(id,owner,hash) values(${id},${owner},${hash(token)})`);
    });
    return { id, token };
  });
  app.delete("/api/servers/keys/:id", async (req, reply) => {
    const owner = requireActor(await lookup(db, req, cfg.now())).user;
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    await db.execute(sql`delete from servers where owner=${owner} and id=${id}`);
    return reply.code(204).send();
  });
  app.post("/api/servers/heartbeat", async (req, reply) => {
    const token = /^Bearer (us_[\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw new Problem(401, "Falta la credencial de servidor.");
    const { address, active } = z
      .object({ address: z.union([originSchema, z.literal("")]), active: z.boolean() })
      .parse(req.body);
    const now = cfg.now();
    const [item] = await rows<{ id: string }>(
      db,
      sql`update servers set last_beat=${active ? now : 0},expires=case when ${active} then expires else 0 end
 where hash=${hash(token)} and (not ${active} or last_beat<=${now - 10000}) returning id`,
    );
    if (!item) throw new Problem(403, "Credencial no válida o latidos demasiado frecuentes.");
    if (active) {
      const challenge = randomBytes(16).toString("hex");
      const data = await probe(
        new URL(originSchema.parse(address) + "/probe/" + challenge),
        !!cfg.steam.simulated,
      ).catch(() => null);
      const result = z
        .object({
          proof: z.literal(createHmac("sha256", token).update(challenge).digest("hex")),
          info: serverInfoSchema,
        })
        .safeParse(data);
      if (!result.success || result.data.info.visibility !== "public" || result.data.info.auth !== "steam")
        throw new Problem(422, "No se ha podido verificar el servidor público.");
      await db.execute(
        sql`update servers set address=${address},info=${JSON.stringify(result.data.info)},expires=${now + 60000} where id=${item.id} and last_beat=${now}`,
      );
    }
    return reply.code(204).send();
  });
}
