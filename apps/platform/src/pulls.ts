import { ballot, loadPulls, pullBoard, pullVote, type Pull } from "@universe/shared";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { lookup, requireActor, type Settings } from "./auth.js";
import { rows, type Database } from "./database.js";
import { Problem, readRules } from "./governance.js";

export type PullSource = () => Promise<Pull[]>;

/** Sin token, GitHub admite 60 peticiones por hora. Cada lectura hace dos y se comparte entre jugadores. */
const CACHE_MS = 150_000;

/** Reutiliza la última lectura de GitHub, también si la siguiente falla. */
export function pullSource(now: () => number, load: PullSource = () => loadPulls(process.env.GITHUB_TOKEN)) {
  let latest: Promise<Pull[]> | undefined;
  let expires = 0;
  return () => {
    if (!latest || now() >= expires) {
      const previous = latest;
      expires = now() + CACHE_MS;
      latest = load().catch(() => {
        if (previous) return previous;
        throw new Problem(503, "GitHub no responde. Vuelve a intentarlo en unos minutos.");
      });
    }
    return latest;
  };
}

export function pullRoutes(
  app: FastifyInstance,
  db: Database,
  cfg: Settings,
  source: PullSource,
  config?: string,
) {
  const { now } = cfg;
  async function ballots(pulls: Pull[], viewer: string | null) {
    const counts = pulls.length
      ? await rows<{ pull: number; revision: string; votes: number; mine: boolean }>(
          db,
          sql`select pull,revision,count(*)::int as votes,coalesce(bool_or(steam_id=${viewer}),false) as mine
          from pull_votes where pull in ${pulls.map((p) => p.number)} group by pull,revision`,
        )
      : [];
    return pulls.map((p) => {
      const own = counts.filter((c) => c.pull === p.number);
      const sum = (list: typeof own) => list.reduce((total, c) => total + c.votes, 0);
      return {
        ...p,
        votes: sum(own),
        outdated: sum(own.filter((c) => c.revision !== p.revision)),
        mine: own.some((c) => c.mine),
      };
    });
  }
  /** Fecha desde la que puede votar una cuenta reciente, o `null` si ya puede. */
  async function waitUntil(since: number) {
    // La antigüedad mínima es común a todas las categorías.
    const { minAccountAgeDays } = await readRules("content", config);
    const from = since + minAccountAgeDays * 86400000;
    return from > now() ? from : null;
  }

  app.get("/api/pulls", async (req) => {
    const actor = await lookup(db, req, now());
    const person = actor && !actor.agent ? actor : null;
    return pullBoard.parse({
      steamId: person?.user ?? null,
      simulated: !!cfg.steam.simulated,
      votesFrom: person ? await waitUntil(person.since) : null,
      pulls: await ballots(await source(), person?.user ?? null),
    });
  });

  app.post(
    "/api/pulls/:number/vote",
    { schema: { body: z.toJSONSchema(pullVote, { target: "draft-7" }) } },
    async (req) => {
      const { user, since } = requireActor(await lookup(db, req, now()));
      const { number } = z.object({ number: z.coerce.number().int().positive() }).parse(req.params);
      const { voted } = pullVote.parse(req.body);
      const pull = (await source()).find((p) => p.number === number);
      if (!pull) throw new Problem(404, "Esta propuesta ya no está abierta.");
      if (await waitUntil(since))
        throw new Problem(403, "La cuenta aún no alcanza la antigüedad mínima verificable.");
      await db.transaction(async (tx) => {
        if (!voted) {
          await tx.execute(sql`delete from pull_votes where pull=${number} and steam_id=${user}`);
          return;
        }
        await tx.execute(sql`select set_config('universe.human',${user},true)`);
        await tx.execute(sql`insert into pull_votes values (${number},${user},${pull.revision},${now()})
          on conflict(pull,steam_id) do update set revision=excluded.revision,happened=excluded.happened`);
      });
      return ballot.parse((await ballots([pull], user))[0]);
    },
  );
}
