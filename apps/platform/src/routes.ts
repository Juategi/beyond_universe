import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { community, files, newProposal, proposal, vote } from "@universe/shared";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { lookup, requireActor, type Actor, type Settings } from "./auth.js";
import { rows, type Database } from "./database.js";
import { castVote, closeDue, list, locked, Problem, readRules } from "./governance.js";
import type { Repository } from "./repository.js";

const body = (schema: z.ZodType) => ({
  schema: { body: z.toJSONSchema(schema, { target: "draft-7", io: "input" }) },
});
const identifier = z.object({ id: z.uuid() });
const path = "/api/proposals/:id";
const action = (db: Database, id: string, actor: Actor, operation: string, now: number) =>
  db.execute(sql`
  insert into actions values(${id},${actor.user},${actor.agent},${operation},${now})`);

export function routes(
  app: FastifyInstance,
  db: Database,
  cfg: Settings,
  repo?: Repository,
  config?: string,
) {
  const { now } = cfg;
  function pipeline() {
    if (!repo) throw new Problem(503, "El operador aún no ha configurado Git y la CI.");
    return repo;
  }
  async function get(id: string, user: string | null) {
    const [item] = await list(db, user, id);
    if (!item) throw new Problem(404, "Propuesta desconocida.");
    return proposal.parse(item);
  }
  app.get(
    "/api/source",
    { schema: { querystring: { type: "object", properties: { path: { type: "string" } } } } },
    async (req) => {
      const { path } = z.object({ path: z.string().optional() }).parse(req.query);
      return pipeline().inspect(path);
    },
  );
  app.get(path + "/diff", async (req) => {
    const { id } = identifier.parse(req.params);
    const { revision } = await get(id, null);
    if (!revision) throw new Problem(404, "Aún no hay cambios.");
    return { revision, diff: await pipeline().diff(revision) };
  });
  app.get("/api/community", async (req) => {
    const actor = await lookup(db, req, now());
    await closeDue(db, now());
    const user = actor?.user ?? null;
    const tokens =
      actor && !actor.agent
        ? await rows(
            db,
            sql`select id,name,scopes,expires::float8 from agent_tokens where steam_id=${user} and not revoked and expires>${now()}`,
          )
        : [];
    return community.parse({
      steamId: user,
      simulated: !!cfg.steam.simulated,
      maintainer: !!actor && !actor.agent && cfg.maintainers.includes(actor.user),
      pipeline: !!repo,
      eligibleSince: actor?.since ?? null,
      tokens,
      proposals: await list(db, actor?.agent ? null : user),
    });
  });
  app.get(path, async (req) => {
    const { id } = identifier.parse(req.params);
    const actor = await lookup(db, req, now());
    await closeDue(db, now());
    return get(id, actor?.agent ? null : (actor?.user ?? null));
  });
  app.post("/api/proposals", body(newProposal), async (req, reply) => {
    const actor = requireActor(await lookup(db, req, now()), "proposals:create");
    const data = newProposal.parse(req.body);
    const id = randomUUID(),
      target = data.category === "architecture" ? null : (data.target ?? null);
    await db.transaction(async (tx) => {
      await tx.execute(sql`insert into proposals(id,title,description,category,target,author,created) values
        (${id},${data.title},${data.description},${data.category},${target},${actor.user},${now()})`);
      await action(tx, id, actor, "create", now());
      await repo?.create({ id, target });
    });
    return reply.code(201).send(await get(id, null));
  });
  app.post(path + "/vote", body(vote), async (req) => {
    const actor = requireActor(await lookup(db, req, now()));
    const { id } = identifier.parse(req.params);
    const { approve } = vote.parse(req.body);
    await closeDue(db, now());
    await db.transaction(async (tx) => {
      await castVote(tx, await locked(tx, id, actor.user), actor.user, actor.since, approve, now());
    });
    return get(id, actor.user);
  });
  app.post(path + "/review", async (req) => {
    const actor = requireActor(await lookup(db, req, now()));
    const { id } = identifier.parse(req.params);
    await db.transaction(async (tx) => {
      const p = await locked(tx, id, actor.user);
      if (!cfg.maintainers.includes(actor.user) || p.author === actor.user)
        throw new Problem(403, "Hace falta otro mantenedor.");
      if (p.status !== "preview_ready") throw new Problem(409, "Falta una preview validada.");
      await tx.execute(sql`update proposals set reviewer=${actor.user} where id=${id}`);
      await action(tx, id, actor, "review", now());
    });
    return get(id, actor.user);
  });
  app.post(path + "/integration", async (req) => {
    const actor = requireActor(await lookup(db, req, now()), "integration:request");
    const { id } = identifier.parse(req.params);
    await db.transaction(async (tx) => {
      const p = await locked(tx, id, actor.user);
      if (actor.user !== p.author) throw new Problem(403, "Solo el autor puede solicitar la integración.");
      if (p.status !== "preview_ready" || !p.revision) throw new Problem(409, "Falta una preview validada.");
      const rules = await readRules(p.category, config);
      if (rules.requiresMaintainerReview && !p.reviewer)
        throw new Problem(409, "Falta la revisión de un mantenedor.");
      await tx.execute(
        sql`update proposals set status='voting',rules=${JSON.stringify(rules)},closes=${now() + Math.ceil(rules.durationHours * 3600000)} where id=${id}`,
      );
      await action(tx, id, actor, "integration", now());
    });
    return get(id, actor.agent ? null : actor.user);
  });

  for (const operation of ["files", "checks", "merge"] as const) {
    app.post(path + "/" + operation, operation === "files" ? body(files) : {}, async (req) => {
      const actor = requireActor(
        await lookup(db, req, now()),
        operation === "merge" ? undefined : operation === "files" ? "files:write" : "checks:run",
      );
      const { id } = identifier.parse(req.params);
      const git = pipeline();
      const merge = operation === "merge";
      await closeDue(db, now());
      const p = await db.transaction(async (tx) => {
        const current = await locked(tx, id, actor.user);
        if (merge) {
          if (!cfg.maintainers.includes(actor.user)) throw new Problem(403, "Se necesita un mantenedor.");
          if (current.status !== "approved")
            throw new Problem(409, "Se necesita la aprobación de la comunidad.");
        } else {
          if (current.author !== actor.user) throw new Problem(403, "La propuesta pertenece a otra persona.");
          if (!["draft", "in_development", "checks_failed", "preview_ready"].includes(current.status))
            throw new Problem(409, "Esta propuesta está bloqueada.");
          if (operation === "files") {
            if (!current.revision) await git.ensureBranch(current);
            const { paths, permissions, revision } = await git.commit(current, files.parse(req.body).files);
            await tx.execute(
              sql`update proposals set revision=${revision},changes=${JSON.stringify(paths)},permissions=${JSON.stringify(permissions)},reviewer=null where id=${id}`,
            );
          } else if (!current.revision) throw new Problem(409, "La rama aún no tiene cambios.");
        }
        await action(tx, id, actor, operation, now());
        await tx.execute(
          sql`update proposals set status=${merge ? "merging" : "checks_running"},report='' where id=${id}`,
        );
        return (await list(tx, null, id))[0]!;
      });
      // No se retienen ni una conexión ni el bloqueo de la fila durante la CI.
      try {
        const release = await git.check(p, merge);
        await db.execute(
          sql`update proposals set status=${merge ? "merged" : "preview_ready"},release=${release},report='Lint, tipos, manifiestos, tests, simulación headless y build superados.' where id=${id}`,
        );
      } catch (error) {
        const report =
          error instanceof Problem
            ? error.message
            : "Falló Git o Docker. Consulta el registro de la plataforma.";
        if (!(error instanceof Problem)) req.log.error(error);
        await db.execute(
          sql`update proposals set status=${merge ? "approved" : "checks_failed"},report=${report} where id=${id}`,
        );
      }
      return get(id, actor.agent ? null : actor.user);
    });
  }
  app.get(path + "/artifact/:kind", async (req, reply) => {
    const { id, kind } = identifier
      .extend({ kind: z.enum(["preview", "release", "preview.sig", "release.sig"]) })
      .parse(req.params);
    const p = await get(id, null);
    const name = kind.startsWith("release") ? p.release : p.revision;
    if (!name || ["draft", "checks_running", "checks_failed", "in_development"].includes(p.status))
      throw new Problem(404, "Paquete no disponible.");
    const file = name + ".tar.gz" + (kind.endsWith(".sig") ? ".sig" : "");
    return reply
      .header("Content-Disposition", "attachment; filename=" + file)
      .type("application/octet-stream")
      .send(await readFile(join(pipeline().artifacts, id, file)));
  });
}
