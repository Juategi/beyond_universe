import { readFile } from "node:fs/promises";
import { sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

export type Database = PgDatabase<PgQueryResultHKT>;
export async function rows<T>(db: Database, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as { rows: T[] };
  return result.rows;
}

export async function migrate(db: Database) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(8612934)`);
    await tx.execute(sql`create table if not exists migrations (version integer primary key)`);
    for (const version of [1, 2, 3]) {
      if ((await rows(tx, sql`select 1 from migrations where version=${version}`)).length) continue;
      const source = await readFile(new URL(`../migrations/00${version}.sql`, import.meta.url), "utf8");
      // Una sentencia por consulta preparada, conservando el cuerpo de PL/pgSQL.
      for (const statement of source.split(/;\r?\n(?=CREATE|$)/).filter((s) => s.trim()))
        await tx.execute(sql.raw(statement));
      await tx.execute(sql`insert into migrations values (${version})`);
    }
  });
}

export async function connect() {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://universe:universe@localhost:5432/universe",
  });
  const db = drizzle(pool);
  try {
    await migrate(db);
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { db, close: () => pool.end() };
}
