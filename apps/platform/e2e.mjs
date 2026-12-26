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
await app.listen({ host: "127.0.0.1", port: 3180 });
