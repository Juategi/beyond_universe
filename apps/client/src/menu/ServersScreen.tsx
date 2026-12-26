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
  if (platformUnavailable) return <p>Configura UNIVERSE_PLATFORM para iniciar sesión con Steam.</p>;
  return (
    <p>
      {session?.simulated && <strong>Simulador de Steam · solo pruebas · </strong>}
      {session?.steamId ? (
        "Al entrar compartes tu SteamID con este servidor."
      ) : (
        <a href="/api/steam" target="_blank" rel="noopener">
          {session?.simulated ? "Abrir simulador" : "Iniciar sesión con Steam"}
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
      setError("Inicia sesión con Steam. Se admiten hasta cinco claves por cuenta.");
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void update("GET");
        else setSecret("");
      }}
    >
      <summary>Publicar mi servidor</summary>
      <p>Guarda la clave en DIRECTORY_TOKEN. Solo se muestra una vez. Revocarla retira el anuncio.</p>
      <button onClick={() => void update("POST")}>Crear clave de servidor</button>
      {secret && <input aria-label="Clave del servidor" readOnly value={secret} />}
      {error && (
        <div>
          {error} <SteamSession />
        </div>
      )}
      {keys.map((k) => (
        <p key={k.id}>
          {k.address ?? k.id} <button onClick={() => void update("DELETE", "/" + k.id)}>Revocar</button>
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
        if (!controller.signal.aborted) setError("Directorio no disponible. Puedes conectar por dirección.");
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
      setError("No se pudo consultar el servidor. Comprueba la dirección, el puerto y la versión.");
    } finally {
      setBusy(false);
    }
  }
  if (play && selected)
    return createPortal(
      <Suspense fallback={<p>Cargando el motor…</p>}>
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
        <button onClick={back}>VOLVER</button>
        {browse ? (
          <>
            <h2>Servidores públicos</h2>
            <button
              disabled={busy}
              onClick={() => {
                setError("");
                select(null);
                refresh((n) => n + 1);
              }}
            >
              Actualizar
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
              Dirección o código{" "}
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
              Consultar servidor
            </button>
          </form>
        )}
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {busy && <p>Consultando…</p>}
      {browse && !selected && (
        <>
          {!list && !error && <p>Buscando servidores…</p>}
          {list?.length === 0 && <p>No hay servidores públicos activos.</p>}
          {list?.map(({ address, info: s }) => (
            <article key={address} className="actions">
              <div className="wide">
                <h3>
                  {s.name} · {s.players.online}/{s.players.max}
                </h3>
                {s.world} · {s.gameMode} · {badge(s)} · v{s.universeVersion}{" "}
                {s.passwordProtected && "· Con contraseña"}
                <br />
                {address}
              </div>
              <button disabled={busy || !compatible(s)} onClick={() => void inspect(address)}>
                {compatible(s) ? "Ver permisos" : "Versión incompatible"}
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
            {selected.address} · {info.world} · {info.gameMode} ·{" "}
            {info.auth === "steam" ? "Steam" : "Invitado"}
          </p>
          <h2>Permisos de los plugins</h2>
          <p>
            Los plugins se ejecutan en el servidor. Solo se reciben datos de juego. Los modelos glTF remotos
            están pendientes.
          </p>
          {info.lock.length === 0 && <p>Sin plugins.</p>}
          {info.lock.map((p) => (
            <details key={p.id} open>
              <summary>
                {p.id} · {p.version} · {known(p) ? "Coincide con tu versión" : "Modificado"}
              </summary>
              <p>{p.permissions.join(" · ") || "Sin permisos"}</p>
              <small>{p.integrity}</small>
            </details>
          ))}
          {info.auth === "steam" && <SteamSession />}
          {info.passwordProtected && (
            <label className="setting">
              Contraseña de acceso{" "}
              <input
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {selected.address.startsWith("http:") && (
            <p>Conexión sin cifrar. Úsala solo en una red de confianza.</p>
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
                ? "Versión incompatible"
                : info.players.online >= info.players.max
                  ? "Servidor lleno"
                  : "Aceptar y entrar"}
            </button>
            <button onClick={() => select(null)}>Cancelar</button>
          </div>
        </article>
      )}
    </section>
  );
}
