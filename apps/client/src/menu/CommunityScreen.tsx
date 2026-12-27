import {
  category,
  community,
  newProposal,
  newToken,
  scopes,
  tokenResult,
  type Proposal,
} from "@universe/shared";
import { desktop } from "../desktop";
import { useEffect, useState } from "react";
import { z } from "zod";

type Data = z.infer<typeof community>;
const categories: Record<Proposal["category"], string> = {
  content: "Content",
  mechanic: "Mechanic",
  system: "System",
  gamemode: "Game mode",
  architecture: "Architecture",
};
const labels: Record<Proposal["status"], string> = {
  draft: "Draft",
  in_development: "In development",
  checks_running: "Checks running",
  checks_failed: "Checks failed",
  preview_ready: "Preview available",
  voting: "Voting open",
  approved: "Approved",
  expired: "No quorum",
  rejected: "Rejected",
  merging: "Merging",
  merged: "Merged",
};
const grants: Record<z.infer<typeof scopes>, string> = {
  "proposals:create": "Create proposals",
  "files:write": "Submit changes and run checks",
  "checks:run": "Rerun checks",
  "integration:request": "Request a vote",
};
const date = (ms: number) => new Date(ms).toLocaleString("en-US");
async function request(path: string, method = "GET", payload?: unknown) {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "X-Universe": "1", ...(payload ? { "Content-Type": "application/json" } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  if (res.status === 204) return;
  const data: unknown = await res.json();
  if (!res.ok) throw new Error(z.object({ message: z.string() }).parse(data).message);
  return data;
}
const load = async () => community.parse(await request("community"));
type Run = (path: string, data?: unknown, method?: string) => Promise<boolean>;

export default function CommunityScreen({
  contribute,
  onBack,
  onToggle,
}: {
  contribute: boolean;
  onBack: () => void;
  onToggle: () => void;
}) {
  const [data, setData] = useState<Data>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [filter, setFilter] = useState("all");
  const unavailable =
    desktop && !desktop.platformEnabled
      ? "Set UNIVERSE_PLATFORM to access the community from the desktop app. You can keep playing locally."
      : "Could not connect to the platform. You can keep playing locally.";
  useEffect(() => {
    let current = true;
    void load()
      .then((result) => {
        if (current) setData(result);
      })
      .catch(() => {
        if (current) setError(unavailable);
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [unavailable]);
  const run: Run = async (path, payload, method = "POST") => {
    setBusy(true);
    setError("");
    setToken("");
    try {
      if (path) {
        const result = await request(path, method, payload);
        if (path === "tokens") setToken(tokenResult.parse(result).token);
      }
      setData(await load());
      return true;
    } catch (err) {
      setError(
        err instanceof Error &&
          !(err instanceof TypeError || err instanceof SyntaxError || err instanceof z.ZodError)
          ? err.message
          : unavailable,
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  const items =
    data?.proposals.filter((p) =>
      contribute
        ? p.author === data.steamId
        : filter === "all" ||
          (filter === "history" ? ["approved", "merged"].includes(p.status) : p.status === filter),
    ) ?? [];
  return (
    <section className="worlds community" aria-label={contribute ? "Contribute" : "Community"}>
      <div className="worlds-head">
        <h2>{contribute ? "MY CONTRIBUTIONS" : "PROPOSALS"}</h2>
        <div className="actions">
          <button disabled={busy} onClick={() => void run("")}>
            Refresh
          </button>
          <button
            onClick={() => {
              setToken("");
              onToggle();
            }}
          >
            {contribute ? "COMMUNITY" : "CONTRIBUTE"}
          </button>
          <button onClick={onBack}>BACK</button>
        </div>
      </div>
      {busy && <p role="status">Contacting the platform…</p>}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="world-row">
            {data.simulated && <strong>Steam simulator · testing only</strong>}
            {data.steamId ? (
              <>
                <span>Steam · {data.steamId}</span>
                <button disabled={busy} onClick={() => void run("logout")}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <span>Sign in with Steam to contribute and vote.</span>
                <a href="/api/steam">
                  {data.simulated ? "Sign in with the simulator" : "Sign in with Steam"}
                </a>
              </>
            )}
          </div>
          {!data.pipeline && (
            <p className="muted">Git and automated checks are not configured yet. You can save drafts.</p>
          )}
          <fieldset disabled={busy}>
            {contribute && data.steamId && (
              <AuthorTools data={data} run={run} token={token} dismiss={() => setToken("")} />
            )}
            {!contribute && (
              <div className="actions">
                {[
                  ["all", "All"],
                  ["voting", "Being voted on"],
                  ["history", "Approved history"],
                ].map(([key, title]) => (
                  <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key!)}>
                    {title}
                  </button>
                ))}
              </div>
            )}
            {items.length === 0 ? (
              <p className="muted">There are no proposals in this section.</p>
            ) : (
              items.map((p) => <ProposalCard key={p.id} p={p} data={data} run={run} />)
            )}
          </fieldset>
        </>
      )}
    </section>
  );
}

function AuthorTools({
  data,
  run,
  token,
  dismiss,
}: {
  data: Data;
  run: Run;
  token: string;
  dismiss: () => void;
}) {
  const [kind, setKind] = useState("system");
  const [message, setMessage] = useState("");
  return (
    <>
      {message && (
        <p className="notice" role="alert">
          {message}
        </p>
      )}
      <details open>
        <summary>New proposal</summary>
        <form
          className="world-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const input = newProposal.safeParse(Object.fromEntries(new FormData(form)));
            setMessage(input.success ? "" : "Check the title, the description and the target.");
            if (input.success && (await run("proposals", input.data))) {
              form.reset();
              setKind("system");
            }
          }}
        >
          <label className="setting">
            Title
            <input name="title" required minLength={3} maxLength={100} pattern=".*\S.+" />
          </label>
          <label className="setting">
            Category
            <select name="category" value={kind} onChange={(e) => setKind(e.target.value)}>
              {category.options.map((k) => (
                <option key={k} value={k}>
                  {categories[k]}
                </option>
              ))}
            </select>
          </label>
          {kind !== "architecture" && (
            <label className="setting">
              Target identifier
              <input name="target" required pattern="[a-z][a-z0-9\-]{1,47}" placeholder="my-plugin" />
            </label>
          )}
          <label className="setting wide">
            Description
            <textarea name="description" rows={2} minLength={5} maxLength={4000} required />
          </label>
          <button className="primary">Create proposal</button>
        </form>
      </details>
      <details>
        <summary>Agents · {data.tokens.length} active</summary>
        <p>Permissions last 30 days. An agent can never vote.</p>
        <form
          className="world-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const input = newToken.safeParse({ name: f.get("name"), scopes: f.getAll("scopes") });
            setMessage(input.success ? "" : "Enter the name and at least one permission.");
            if (input.success && (await run("tokens", input.data))) form.reset();
          }}
        >
          <label className="setting">
            Agent name
            <input required name="name" maxLength={64} />
          </label>
          {scopes.options.map((k) => (
            <label key={k}>
              <input
                name="scopes"
                type="checkbox"
                value={k}
                defaultChecked={k === "proposals:create" || k === "files:write"}
              />
              {grants[k]}
            </label>
          ))}
          <button className="primary">Create token</button>
        </form>
        {token && (
          <div className="world-row">
            <label>
              Save the token now. It is only shown once.
              <input aria-label="Agent token" readOnly value={token} onFocus={(e) => e.target.select()} />
            </label>
            <button onClick={dismiss}>Hide</button>
          </div>
        )}
        {data.tokens.map((t) => (
          <div key={t.id} className="world-row">
            <span>
              {t.name} · expires on {date(t.expires)}
            </span>
            <span>{t.scopes.map((s) => grants[s]).join(" · ")}</span>
            <button className="danger" onClick={() => void run("tokens/" + t.id, undefined, "DELETE")}>
              Revoke
            </button>
          </div>
        ))}
      </details>
    </>
  );
}

function ProposalCard({ p, data, run }: { p: Proposal; data: Data; run: Run }) {
  const total = p.yes + p.no;
  const path = "proposals/" + p.id + "/";
  const canVote = data.steamId && p.status === "voting" && p.rules;
  const owner = data.steamId === p.author;
  const available = [
    "preview_ready",
    "voting",
    "approved",
    "rejected",
    "expired",
    "merging",
    "merged",
  ].includes(p.status);
  return (
    <article aria-label={p.title}>
      <div className="worlds-head">
        <h3>{p.title}</h3>
        <span>
          {categories[p.category]} · {labels[p.status]} {p.release}
        </span>
      </div>
      <p>{p.description}</p>
      <p className="muted">
        Steam {p.author} · {date(p.created)} {p.agents.length > 0 && " · Agents " + p.agents.join(", ")}
      </p>
      <p>
        {total} votes · {total ? Math.round((100 * p.yes) / total) + "% for" : "no results"} · {p.yes} for ·{" "}
        {p.no} against
      </p>
      {p.rules && p.closes && (
        <p>
          Closes {date(p.closes)} · quorum {p.rules.quorum} · approval {p.rules.approval * 100}% · minimum
          account age {p.rules.minAccountAgeDays} days
        </p>
      )}
      {p.mine !== null && <p>Your vote was {p.mine ? "for" : "against"}.</p>}
      <div className="actions">
        {canVote &&
          (p.mine === null || p.rules?.allowVoteChange) &&
          [true, false].map((approve) => (
            <button
              key={String(approve)}
              disabled={p.mine === approve}
              onClick={() => void run(path + "vote", { approve })}
            >
              {approve ? "Vote for" : "Vote against"}
            </button>
          ))}
        {owner && p.status === "preview_ready" && (
          <button onClick={() => void run(path + "integration")}>Request a vote</button>
        )}
        {owner && p.status === "checks_failed" && (
          <button onClick={() => void run(path + "checks")}>Rerun checks</button>
        )}
        {data.maintainer && !owner && p.status === "preview_ready" && !p.reviewer && (
          <button onClick={() => void run(path + "review")}>Approve technical review</button>
        )}
        {data.maintainer && p.status === "approved" && (
          <button onClick={() => void run(path + "merge")}>Merge and publish</button>
        )}
        {available && (
          <>
            <a href={"/api/" + path + "artifact/preview"}>Download preview</a>
            <a href={"/api/" + path + "artifact/preview.sig"}>Preview signature</a>
          </>
        )}
        {p.release && (
          <>
            <a href={"/api/" + path + "artifact/release"}>Download release</a>
            <a href={"/api/" + path + "artifact/release.sig"}>Release signature</a>
          </>
        )}
      </div>
      <details>
        <summary>Changes and checks</summary>
        <p>
          {p.id} · {p.target} · {p.revision}
        </p>
        {p.reviewer && <p>Reviewed by {p.reviewer}</p>}
        <p>{p.changes.join(", ") || "No changes submitted."}</p>
        {p.revision && (
          <a href={"/api/" + path + "diff"} target="_blank" rel="noreferrer">
            View the branch diff
          </a>
        )}
        <p>Requested permissions · {p.permissions.join(", ") || "none"}</p>
        <pre>{p.report || "Checks pending."}</pre>
      </details>
    </article>
  );
}
