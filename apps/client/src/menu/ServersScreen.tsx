import { desktop } from "../desktop";
import { createPortal } from "react-dom";
import { useEffect, useState, lazy, Suspense } from "react";
import { directorySchema, serverInfoSchema, type ServerInfo } from "@universe/protocol";
import type { Settings } from "../settings";
import { addressOf, compatible, badge, known } from "./servers";
import { steamId } from "@universe/shared";
import { z } from "zod";

const NetworkGame = lazy(() => import("../game/NetworkGame"));
type Target = { address: string; info: ServerInfo };
const keysSchema = z.array(z.object({ id: z.uuid(), address: z.string().nullable() }));

const platformUnavailable = desktop && !desktop.platformEnabled;
const sessionSchema = z.object({ steamId: steamId.nullable(), simulated: z.boolean() });
function SteamSession() {
  const [session, setSession] = useState<z.infer<typeof sessionSchema> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const check = () => {
      void fetch("/api/session", { signal: controller.signal })
        .then((r) => r.json())
        .then((data) => setSession(sessionSchema.parse(data)))
        .catch(() => setSession(null));
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      controller.abort();
      window.removeEventListener("focus", check);
    };
  }, []);
  if (platformUnavailable) return <p>Set UNIVERSE_PLATFORM to sign in with Steam.</p>;
  return (
    <p>
      {session?.simulated && <strong>Steam simulator · testing only · </strong>}
      {session?.steamId ? (
        "When you join, you share your SteamID with this server."
      ) : (
        <a href="/api/steam" target="_blank" rel="noopener">
          {session?.simulated ? "Open simulator" : "Sign in with Steam"}
        </a>
      )}
    </p>
  );
}
function DirectoryKeys() {
  const [keys, setKeys] = useState<z.infer<typeof keysSchema>>([]);
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  async function update(method: string, id = "") {
    setError("");
    setSecret("");
    try {
      const r = await fetch("/api/servers/keys" + id, { method, headers: { "X-Universe": "1" } });
      if (!r.ok) throw new Error();
      if (method === "POST") setSecret(z.object({ token: z.string() }).parse(await r.json()).token);
      setKeys(keysSchema.parse(await (method === "GET" ? r : await fetch("/api/servers/keys")).json()));
    } catch {
      setError("Sign in with Steam. Each account can have up to five keys.");
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void update("GET");
        else setSecret("");
      }}
    >
      <summary>Publish my server</summary>
      <p>Save the key in DIRECTORY_TOKEN. It is only shown once. Revoking it removes the listing.</p>
      <button onClick={() => void update("POST")}>Create server key</button>
      {secret && <input aria-label="Server key" readOnly value={secret} />}
      {error && (
        <div>
          {error} <SteamSession />
        </div>
      )}
      {keys.map((k) => (
        <p key={k.id}>
          {k.address ?? k.id} <button onClick={() => void update("DELETE", "/" + k.id)}>Revoke</button>
        </p>
      ))}
    </details>
  );
}

export default function ServersScreen({
  browse,
  back,
  settings,
}: {
  browse: boolean;
  back: () => void;
  settings: Settings;
}) {
  const [value, setValue] = useState("127.0.0.1:7777");
  const [list, setList] = useState<Target[] | null>(null);
  const [selected, select] = useState<Target | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [play, setPlay] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!browse) return;
    const controller = new AbortController();
    void fetch("/api/servers", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (!controller.signal.aborted) setList(directorySchema.parse(data));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Directory unavailable. You can connect by address.");
      });
    return () => controller.abort();
  }, [browse, revision]);
  async function inspect(raw: string) {
    setBusy(true);
    setError("");
    select(null);
    setPassword("");
    try {
      const address = addressOf(raw);
      const r = await fetch(address + "/info", {
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) throw new Error();
      select({ address, info: serverInfoSchema.parse(await r.json()) });
    } catch {
      setError("Could not check the server. Check the address, the port and the version.");
    } finally {
      setBusy(false);
    }
  }
  if (play && selected)
    return createPortal(
      <Suspense fallback={<p>Loading the engine…</p>}>
        <NetworkGame
          {...selected}
          password={password}
          settings={settings}
          exit={() => {
            setPlay(false);
            select(null);
            setPassword("");
            refresh((n) => n + 1);
          }}
        />
      </Suspense>,
      document.body,
    );
  const info = selected?.info;
  return (
    <section className="worlds community servers">
      <div className="actions">
        <button onClick={back}>BACK</button>
        {browse ? (
          <>
            <h2>Public servers</h2>
            <button
              disabled={busy}
              onClick={() => {
                setError("");
                select(null);
                refresh((n) => n + 1);
              }}
            >
              Refresh
            </button>
          </>
        ) : (
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              void inspect(value);
            }}
          >
            <label className="setting">
              Address or code{" "}
              <input
                required
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  select(null);
                }}
              />
            </label>
            <button className="primary" disabled={busy}>
              Check server
            </button>
          </form>
        )}
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {busy && <p>Checking…</p>}
      {browse && !selected && (
        <>
          {!list && !error && <p>Looking for servers…</p>}
          {list?.length === 0 && <p>There are no active public servers.</p>}
          {list?.map(({ address, info: s }) => (
            <article key={address} className="actions">
              <div className="wide">
                <h3>
                  {s.name} · {s.players.online}/{s.players.max}
                </h3>
                {s.world} · {s.gameMode} · {badge(s)} · v{s.universeVersion}{" "}
                {s.passwordProtected && "· Password required"}
                <br />
                {address}
              </div>
              <button disabled={busy || !compatible(s)} onClick={() => void inspect(address)}>
                {compatible(s) ? "View permissions" : "Incompatible version"}
              </button>
            </article>
          ))}
          <DirectoryKeys />
        </>
      )}
      {selected && info && (
        <article>
          <h3>
            {info.name} · {info.players.online}/{info.players.max} · {badge(info)}
          </h3>
          <p>
            {selected.address} · {info.world} · {info.gameMode} · {info.auth === "steam" ? "Steam" : "Guest"}
          </p>
          <h2>Plugin permissions</h2>
          <p>Plugins run on the server. Only game data is received. Remote glTF models are pending.</p>
          {info.lock.length === 0 && <p>No plugins.</p>}
          {info.lock.map((p) => (
            <details key={p.id} open>
              <summary>
                {p.id} · {p.version} · {known(p) ? "Matches your version" : "Modified"}
              </summary>
              <p>{p.permissions.join(" · ") || "No permissions"}</p>
              <small>{p.integrity}</small>
            </details>
          ))}
          {info.auth === "steam" && <SteamSession />}
          {info.passwordProtected && (
            <label className="setting">
              Access password{" "}
              <input
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {selected.address.startsWith("http:") && (
            <p>Unencrypted connection. Only use it on a trusted network.</p>
          )}
          <div className="actions">
            <button
              className="primary"
              disabled={
                (info.auth === "steam" && platformUnavailable) ||
                !compatible(info) ||
                info.players.online >= info.players.max ||
                (info.passwordProtected && !password)
              }
              onClick={() => setPlay(true)}
            >
              {!compatible(info)
                ? "Incompatible version"
                : info.players.online >= info.players.max
                  ? "Server full"
                  : "Accept and join"}
            </button>
            <button onClick={() => select(null)}>Cancel</button>
          </div>
        </article>
      )}
    </section>
  );
}
