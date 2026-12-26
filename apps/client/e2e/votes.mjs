// Servidor de votos ficticio para las pruebas y el desarrollo del juego. Todo queda en memoria.
// El real vive en Juategi/beyond_universe_votes (ADR 0017) y comprueba allí que se entiende con este juego.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { ballot, pullBoard, pullVote } from "@universe/shared";

const port = Number(process.env.VOTES_PORT ?? 3000);
const origin = process.env.VOTES_ORIGIN ?? "http://localhost:5173";
const user = "76561198000000001";

const pull = (number, title, summary, extra = {}) => ({
  number,
  title,
  summary,
  description: `## En pocas palabras\n\n${summary}\n\n## Cómo probarlo\n\nAbre el juego y espera un minuto.`,
  author: "ana",
  created: Date.now() - number * 3600000,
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
    { checks: "failed" },
  ),
];
/** Versión votada por cada cuenta. Un voto de la segunda propuesta es anterior a su último cambio. */
const initial = () =>
  new Map([
    [1, new Map()],
    [2, new Map([["76561198000000002", "a"]]).set("76561198000000003", "b")],
  ]);
/** Cada sesión tiene sus propios votos. Así un reintento o dos pruebas a la vez no se afectan. */
const sessions = new Map();

function count(votes, { number, revision }, viewer) {
  const own = votes.get(number);
  const outdated = [...own.values()].filter((r) => r !== revision).length;
  return ballot.parse({ votes: own.size, outdated, mine: own.has(viewer) });
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, origin);
  const session = /(?:^|; )universe=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1];
  const votes = sessions.get(session) ?? initial();
  const viewer = sessions.has(session) ? user : null;
  const send = (status, data, headers = {}) =>
    res
      .writeHead(status, { "Content-Type": "application/json", ...headers })
      .end(data && JSON.stringify(data));

  if (req.method === "GET" && pathname === "/api/pulls")
    return send(
      200,
      pullBoard.parse({
        steamId: viewer,
        simulated: true,
        votesFrom: null,
        pulls: pulls.map((p) => ({ ...p, ...count(votes, p, viewer) })),
      }),
    );
  if (req.method === "GET" && pathname === "/api/steam") {
    const token = randomUUID();
    sessions.set(token, initial());
    const cookie = `universe=${token}; Path=/api; HttpOnly; SameSite=Lax`;
    return send(302, null, { "Set-Cookie": cookie, Location: origin + "/?community" });
  }
  if (req.method !== "POST") return send(404, { message: "Ruta desconocida." });
  if (req.headers["x-universe"] !== "1") return send(403, { message: "Falta la cabecera de sesión." });
  if (!viewer) return send(401, { message: "Necesitas iniciar sesión con Steam." });
  if (pathname === "/api/logout") {
    sessions.delete(session);
    return send(204);
  }
  const item = pulls.find((p) => pathname === `/api/pulls/${p.number}/vote`);
  if (!item) return send(404, { message: "Esta propuesta ya no está abierta." });
  let body = "";
  for await (const chunk of req) body += chunk;
  if (pullVote.parse(JSON.parse(body)).voted) votes.get(item.number).set(viewer, item.revision);
  else votes.get(item.number).delete(viewer);
  return send(200, count(votes, item, viewer));
}).listen(port, "127.0.0.1", () => console.log(`Votos ficticios para ${origin} en el puerto ${port}`));
