import { readFile } from "node:fs/promises";
import { category, policy, rules, type Proposal } from "@universe/shared";
import { parse } from "yaml";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { rows, type Database } from "./database.js";

export class Problem extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

const config = z
  .strictObject({
    voting: rules.omit({ quorum: true, approval: true, requiresMaintainerReview: true }).extend({
      categories: z.record(category, policy),
    }),
  })
  .refine((c) => c.voting.categories.architecture.requiresMaintainerReview);
export async function readRules(
  kind: Proposal["category"],
  path: string | URL = new URL("../config/governance.yaml", import.meta.url),
) {
  const {
    voting: { categories, ...common },
  } = config.parse(parse(await readFile(path, "utf8")));
  return { ...common, ...categories[kind] };
}

export async function list(db: Database, viewer: string | null, id?: string) {
  return rows<Proposal>(
    db,
    sql`select p.id,p.title,p.description,p.category,p.target,p.author,p.status,p.revision,p.changes,p.permissions,p.report,p.reviewer,p.rules,p.release,created::float8, closes::float8,
    (select count(*)::int from votes where proposal_id=p.id and approve) as yes,
    (select count(*)::int from votes where proposal_id=p.id and not approve) as no,
    (select approve from votes where proposal_id=p.id and steam_id=${viewer}) as mine,
    array(select distinct t.name from actions a join agent_tokens t on t.id=a.agent_id where a.proposal_id=p.id) as agents
    from proposals p ${id ? sql`where p.id=${id}` : sql.empty()} order by p.created desc`,
  );
}

export async function locked(tx: Database, id: string, viewer: string) {
  // Esperar al voto anterior antes de leer el recuento en READ COMMITTED.
  await tx.execute(sql`select id from proposals where id=${id} for update`);
  const [p] = await list(tx, viewer, id);
  if (!p) throw new Problem(404, "Propuesta desconocida.");
  return p;
}

export async function closeDue(db: Database, now: number) {
  const due = await rows<{ id: string }>(
    db,
    sql`select id from proposals where status='voting' and closes<=${now}`,
  );
  for (const { id } of due)
    await db.transaction(async (tx) => {
      const p = await locked(tx, id, "");
      if (p.status !== "voting" || !p.rules) return;
      const total = p.yes + p.no;
      const result =
        total < p.rules.quorum ? "expired" : p.yes / total >= p.rules.approval ? "approved" : "rejected";
      await tx.execute(sql`update proposals set status=${result} where id=${id}`);
    });
}

export async function castVote(
  tx: Database,
  p: Proposal,
  user: string,
  since: number,
  approve: boolean,
  now: number,
) {
  if (p.status !== "voting" || !p.rules || !p.closes || now >= p.closes)
    throw new Problem(409, "La votación no está abierta.");
  if (now - since < p.rules.minAccountAgeDays * 86400000)
    throw new Problem(403, "La cuenta aún no alcanza la antigüedad mínima verificable.");
  if (p.mine !== null && !p.rules.allowVoteChange)
    throw new Problem(409, "Ya votaste. Esta votación no admite cambios.");
  await tx.execute(sql`select set_config('universe.human',${user},true)`);
  await tx.execute(sql`insert into votes values (${p.id},${user},${approve})
    on conflict(proposal_id,steam_id) do update set approve=excluded.approve`);
}
