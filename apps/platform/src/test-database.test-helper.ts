import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "./database.js";
import pg from "pg";
import { drizzle as postgres } from "drizzle-orm/node-postgres";
import { randomUUID } from "node:crypto";

export async function testDatabase() {
  if (process.env.TEST_DATABASE_URL) {
    const schema = "test_" + randomUUID().replaceAll("-", "");
    const connectionString = process.env.TEST_DATABASE_URL;
    const pool = new pg.Pool({ connectionString, options: "-c search_path=" + schema });
    await pool.query("create schema " + schema);
    const db = postgres(pool);
    const close = async () => {
      await pool.query("drop schema " + schema + " cascade");
      await pool.end();
    };
    try {
      await migrate(db);
      return { db, client: { close } };
    } catch (error) {
      await close();
      throw error;
    }
  }
  const client = new PGlite();
  const db = drizzle(client);
  await migrate(db);
  return { db, client };
}
