// Fake votes server for testing and developing the game. Everything stays in memory.
// The real one lives in Juategi/beyond_universe_votes (ADR 0017), which checks there that it works with this game.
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
  description: `## In a few words\n\n${summary}\n\n## How to try it\n\nOpen the game and wait a minute.`,
  author: "ana",
  created: Date.now() - number * 3600000,
  revision: "b",
  checks: "passed",
  ...extra,
});
const pulls = [
  pull(
    1,
    "Gentle rain that wets the ground every few minutes",
    "It rains for a while and the ground glistens.",
  ),
  pull(
    2,
    "Double jump when you press Space in midair",
    "Lets you reach higher. <b>Without</b> changing the normal jump.",
    { checks: "failed" },
  ),
];
/** Version each account voted for. One vote on the second proposal predates its latest change. */
const initial = () =>
  new Map([
    [1, new Map()],
    [2, new Map([["76561198000000002", "a"]]).set("76561198000000003", "b")],
  ]);
/** Each session has its own votes, so a retry or two tests at once do not affect each other. */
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
  if (req.method !== "POST") return send(404, { message: "Unknown route." });
  if (req.headers["x-universe"] !== "1") return send(403, { message: "The session header is missing." });
  if (!viewer) return send(401, { message: "You need to sign in with Steam." });
  if (pathname === "/api/logout") {
    sessions.delete(session);
    return send(204);
  }
  const item = pulls.find((p) => pathname === `/api/pulls/${p.number}/vote`);
  if (!item) return send(404, { message: "This proposal is no longer open." });
  let body = "";
  for await (const chunk of req) body += chunk;
  if (pullVote.parse(JSON.parse(body)).voted) votes.get(item.number).set(viewer, item.revision);
  else votes.get(item.number).delete(viewer);
  return send(200, count(votes, item, viewer));
}).listen(port, "127.0.0.1", () => console.log(`Fake votes for ${origin} on port ${port}`));
