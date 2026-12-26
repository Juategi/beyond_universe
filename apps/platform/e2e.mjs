import { buildApp } from "./src/app.ts";
import { settings } from "./src/auth.ts";
import { Steam } from "./src/steam.ts";
import { testDatabase } from "./src/test-database.test-helper.ts";
import { sql } from "drizzle-orm";
import { readRules } from "./src/governance.ts";

const { db } = await testDatabase();
const cfg = { ...settings(), origin: "http://localhost:5180", steam: new Steam("76561198000000001") };
const app = await buildApp({ db, cfg });
// Datos exclusivos de Playwright para recorrer los controles de voto sin ejecutar Docker en cada test.
const timestamp = Date.now();
await db.execute(sql`insert into accounts values('76561198000000002',${timestamp},null)`);
await db.execute(sql`insert into proposals(id,title,description,author,created,category,status,closes,rules)
 values('710c7959-f49e-4695-a2d5-08656638abe2','Votación de prueba','Propuesta de Playwright','76561198000000002',
 ${timestamp},'content','voting',${timestamp + 3600000},${JSON.stringify(await readRules("content"))})`);
const { gameRoutes } = await import("./e2e-games.mjs");
await gameRoutes(app, db, cfg);
// El juego se sirve en otro origen, con su propia base de datos y propuestas ficticias.
const game = await testDatabase();
const pull = (number, title, summary, extra = {}) => ({
  number,
  title,
  summary,
  description: `## En pocas palabras\n\n${summary}\n\n## Cómo probarlo\n\nAbre el juego y espera un minuto.`,
  author: "ana",
  created: timestamp - number * 3600000,
  revision: "b",
  checks: "passed",
  ...extra,
});
const pulls = [
  pull(1, "Lluvia suave que moja el suelo cada pocos minutos", "Llueve durante un rato y el suelo brilla."),
  pull(
    2,
    "Doble salto al pulsar Espacio en el aire",
    "Permite llegar más alto. <b>Sin</b> cambiar el salto normal.",
    {
      checks: "failed",
    },
  ),
];
await game.db.transaction(async (tx) => {
  for (const id of ["76561198000000002", "76561198000000003"]) {
    await tx.execute(sql`insert into accounts values(${id},${timestamp},null)`);
    await tx.execute(sql`select set_config('universe.human',${id},true)`);
    await tx.execute(
      sql`insert into pull_votes values(2,${id},${id.endsWith("2") ? "a" : "b"},${timestamp})`,
    );
  }
});
const player = await buildApp({
  db: game.db,
  cfg: { ...cfg, origin: "http://localhost:5181" },
  pulls: async () => pulls,
});
await player.listen({ host: "127.0.0.1", port: 3182 });
await app.listen({ host: "127.0.0.1", port: 3180 });
