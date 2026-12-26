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
  content: "Contenido",
  mechanic: "Mecánica",
  system: "Sistema",
  gamemode: "Modo de juego",
  architecture: "Arquitectura",
};
const labels: Record<Proposal["status"], string> = {
  draft: "Borrador",
  in_development: "En desarrollo",
  checks_running: "En pruebas",
  checks_failed: "Pruebas fallidas",
  preview_ready: "Preview disponible",
  voting: "Votación abierta",
  approved: "Aprobada",
  expired: "Sin quórum",
  rejected: "Rechazada",
  merging: "Integrando",
  merged: "Integrada",
};
const grants: Record<z.infer<typeof scopes>, string> = {
  "proposals:create": "Crear propuestas",
  "files:write": "Enviar cambios y ejecutar pruebas",
  "checks:run": "Repetir pruebas",
  "integration:request": "Solicitar votación",
};
const date = (ms: number) => new Date(ms).toLocaleString("es-ES");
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
      ? "Configura UNIVERSE_PLATFORM para acceder a la comunidad desde el escritorio. Puedes seguir jugando en local."
      : "No se pudo conectar con la plataforma. Puedes seguir jugando en local.";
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
    <section className="worlds community" aria-label={contribute ? "Contribuir" : "Comunidad"}>
      <div className="worlds-head">
        <h2>{contribute ? "MIS CONTRIBUCIONES" : "PROPUESTAS"}</h2>
        <div className="actions">
          <button disabled={busy} onClick={() => void run("")}>
            Actualizar
          </button>
          <button
            onClick={() => {
              setToken("");
              onToggle();
            }}
          >
            {contribute ? "COMMUNITY" : "CONTRIBUTE"}
          </button>
          <button onClick={onBack}>VOLVER</button>
        </div>
      </div>
      {busy && <p role="status">Consultando la plataforma…</p>}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="world-row">
            {data.simulated && <strong>Simulador de Steam · solo pruebas</strong>}
            {data.steamId ? (
              <>
                <span>Steam · {data.steamId}</span>
                <button disabled={busy} onClick={() => void run("logout")}>
                  Cerrar sesión
                </button>
              </>
            ) : (
              <>
                <span>Inicia sesión con Steam para contribuir y votar.</span>
                <a href="/api/steam">
                  {data.simulated ? "Entrar con el simulador" : "Iniciar sesión con Steam"}
                </a>
              </>
            )}
          </div>
          {!data.pipeline && (
            <p className="muted">
              Git y pruebas automáticas pendientes de configuración. Se pueden guardar borradores.
            </p>
          )}
          <fieldset disabled={busy}>
            {contribute && data.steamId && (
              <AuthorTools data={data} run={run} token={token} dismiss={() => setToken("")} />
            )}
            {!contribute && (
              <div className="actions">
                {[
                  ["all", "Todas"],
                  ["voting", "En votación"],
                  ["history", "Historial de aprobadas"],
                ].map(([key, title]) => (
                  <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key!)}>
                    {title}
                  </button>
                ))}
              </div>
            )}
            {items.length === 0 ? (
              <p className="muted">No hay propuestas en esta sección.</p>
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
        <summary>Nueva propuesta</summary>
        <form
          className="world-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const input = newProposal.safeParse(Object.fromEntries(new FormData(form)));
            setMessage(input.success ? "" : "Comprueba el título, la descripción y el destino.");
            if (input.success && (await run("proposals", input.data))) {
              form.reset();
              setKind("system");
            }
          }}
        >
          <label className="setting">
            Título
            <input name="title" required minLength={3} maxLength={100} pattern=".*\S.+" />
          </label>
          <label className="setting">
            Categoría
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
              Identificador de destino
              <input name="target" required pattern="[a-z][a-z0-9\-]{1,47}" placeholder="mi-plugin" />
            </label>
          )}
          <label className="setting wide">
            Descripción
            <textarea name="description" rows={2} minLength={5} maxLength={4000} required />
          </label>
          <button className="primary">Crear propuesta</button>
        </form>
      </details>
      <details>
        <summary>Agentes · {data.tokens.length} activos</summary>
        <p>Los permisos duran 30 días. Un agente nunca puede votar.</p>
        <form
          className="world-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const input = newToken.safeParse({ name: f.get("name"), scopes: f.getAll("scopes") });
            setMessage(input.success ? "" : "Indica el nombre y al menos un permiso.");
            if (input.success && (await run("tokens", input.data))) form.reset();
          }}
        >
          <label className="setting">
            Nombre del agente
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
          <button className="primary">Crear token</button>
        </form>
        {token && (
          <div className="world-row">
            <label>
              Guarda el token ahora. Solo se muestra una vez.
              <input aria-label="Token de agente" readOnly value={token} onFocus={(e) => e.target.select()} />
            </label>
            <button onClick={dismiss}>Ocultar</button>
          </div>
        )}
        {data.tokens.map((t) => (
          <div key={t.id} className="world-row">
            <span>
              {t.name} · caduca el {date(t.expires)}
            </span>
            <span>{t.scopes.map((s) => grants[s]).join(" · ")}</span>
            <button className="danger" onClick={() => void run("tokens/" + t.id, undefined, "DELETE")}>
              Revocar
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
        Steam {p.author} · {date(p.created)} {p.agents.length > 0 && " · Agentes " + p.agents.join(", ")}
      </p>
      <p>
        {total} votos · {total ? Math.round((100 * p.yes) / total) + " % a favor" : "sin resultados"} ·{" "}
        {p.yes} a favor · {p.no} en contra
      </p>
      {p.rules && p.closes && (
        <p>
          Cierre {date(p.closes)} · quórum {p.rules.quorum} · aprobación {p.rules.approval * 100} % ·
          antigüedad mínima {p.rules.minAccountAgeDays} días
        </p>
      )}
      {p.mine !== null && <p>Tu voto fue {p.mine ? "a favor" : "en contra"}.</p>}
      <div className="actions">
        {canVote &&
          (p.mine === null || p.rules?.allowVoteChange) &&
          [true, false].map((approve) => (
            <button
              key={String(approve)}
              disabled={p.mine === approve}
              onClick={() => void run(path + "vote", { approve })}
            >
              {approve ? "Votar a favor" : "Votar en contra"}
            </button>
          ))}
        {owner && p.status === "preview_ready" && (
          <button onClick={() => void run(path + "integration")}>Solicitar votación</button>
        )}
        {owner && p.status === "checks_failed" && (
          <button onClick={() => void run(path + "checks")}>Repetir pruebas</button>
        )}
        {data.maintainer && !owner && p.status === "preview_ready" && !p.reviewer && (
          <button onClick={() => void run(path + "review")}>Aprobar revisión técnica</button>
        )}
        {data.maintainer && p.status === "approved" && (
          <button onClick={() => void run(path + "merge")}>Integrar y publicar</button>
        )}
        {available && (
          <>
            <a href={"/api/" + path + "artifact/preview"}>Descargar preview</a>
            <a href={"/api/" + path + "artifact/preview.sig"}>Firma de preview</a>
          </>
        )}
        {p.release && (
          <>
            <a href={"/api/" + path + "artifact/release"}>Descargar versión</a>
            <a href={"/api/" + path + "artifact/release.sig"}>Firma de versión</a>
          </>
        )}
      </div>
      <details>
        <summary>Cambios y pruebas</summary>
        <p>
          {p.id} · {p.target} · {p.revision}
        </p>
        {p.reviewer && <p>Revisión de {p.reviewer}</p>}
        <p>{p.changes.join(", ") || "Sin cambios enviados."}</p>
        {p.revision && (
          <a href={"/api/" + path + "diff"} target="_blank" rel="noreferrer">
            Ver diff de la rama
          </a>
        )}
        <p>Permisos solicitados · {p.permissions.join(", ") || "ninguno"}</p>
        <pre>{p.report || "Pruebas pendientes."}</pre>
      </details>
    </article>
  );
}
