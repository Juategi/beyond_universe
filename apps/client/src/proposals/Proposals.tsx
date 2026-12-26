import { pullUrl, REPOSITORY, type Pull } from "@universe/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  agentPrompt,
  castVote,
  loadBoard,
  logout,
  sorted,
  type Board,
  type BoardItem,
  type Order,
} from "./board";

const CHECKS: Record<NonNullable<Pull["checks"]>, string> = {
  passed: "Pruebas superadas",
  failed: "Pruebas fallidas",
  running: "Pruebas en curso",
};
const day = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Ventana de propuestas del juego. Muestra el tablón de votación y el prompt para crear una. */
export default function Proposals({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [creating, setCreating] = useState(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.focus(); // permite desplazarse con las flechas desde el principio
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="proposals"
      aria-label="Propuestas"
      tabIndex={-1}
      onCancel={onClose}
      // El juego escucha el teclado en la ventana. Al soltar una tecla sí debe enterarse.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h2>PROPUESTAS</h2>
        <div role="group" aria-label="Sección">
          <button type="button" aria-pressed={!creating} onClick={() => setCreating(false)}>
            Votar
          </button>
          <button type="button" aria-pressed={creating} onClick={() => setCreating(true)}>
            Crear la mía
          </button>
        </div>
        <button type="button" onClick={onClose}>
          Volver al juego
        </button>
      </header>
      {creating ? <Create /> : <Vote onCreate={() => setCreating(true)} />}
    </dialog>
  );
}

function Vote({ onCreate }: { onCreate: () => void }) {
  const [board, setBoard] = useState<Board>();
  const [order, setOrder] = useState<Order>("votes");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    loadBoard().then(
      (data) => current && setBoard({ ...data, pulls: sorted(data.pulls, "votes") }),
      () => current && setError("No se pudieron leer las propuestas. Comprueba la conexión."),
    );
    return () => {
      current = false;
    };
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error && err.name === "Error" ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setBusy(false);
    }
  }
  const vote = (item: BoardItem) =>
    run(async () => {
      const result = await castVote(item.number, !item.mine);
      // La lista conserva su orden para que no se mueva bajo el cursor.
      setBoard(
        (b) => b && { ...b, pulls: b.pulls.map((p) => (p.number === item.number ? { ...p, ...result } : p)) },
      );
    });
  const signOut = () =>
    run(async () => {
      await logout();
      const data = await loadBoard();
      setBoard({ ...data, pulls: sorted(data.pulls, order) });
    });

  return (
    <section aria-label="Tablón" aria-busy={!board && !error}>
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          {!board && (
            <a href={`https://github.com/${REPOSITORY}/pulls`} target="_blank" rel="noreferrer">
              Ver las propuestas en GitHub
            </a>
          )}
        </p>
      )}
      {!board && !error && <p role="status">Buscando propuestas…</p>}
      {board && (
        <>
          <Account board={board} busy={busy} onSignOut={() => void signOut()} />
          {board.pulls.length === 0 && (
            <div className="empty">
              <p>Todavía no hay propuestas abiertas.</p>
              <button type="button" className="primary" onClick={onCreate}>
                Crear la primera
              </button>
            </div>
          )}
          {board.online && board.pulls.length > 1 && (
            <div role="group" aria-label="Orden" className="order">
              {(["votes", "recent"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={order === key}
                  onClick={() => {
                    setOrder(key);
                    setBoard({ ...board, pulls: sorted(board.pulls, key) });
                  }}
                >
                  {key === "votes" ? "Más votadas" : "Más recientes"}
                </button>
              ))}
            </div>
          )}
          {board.pulls.map((item) => (
            <Proposal
              key={item.number}
              item={item}
              online={board.online}
              canVote={!busy && board.steamId !== null && board.votesFrom === null}
              onVote={() => void vote(item)}
            />
          ))}
        </>
      )}
    </section>
  );
}

function Account({ board, busy, onSignOut }: { board: Board; busy: boolean; onSignOut: () => void }) {
  if (!board.online)
    return (
      <p className="account">
        La votación no está disponible ahora mismo. Puedes leer las propuestas y crear la tuya.
      </p>
    );
  if (!board.steamId)
    return (
      <p className="account">
        <span>Tienes un voto para cada propuesta.</span>
        <a className="button" href="/api/steam">
          {board.simulated ? "Entrar con el simulador de Steam" : "Iniciar sesión con Steam para votar"}
        </a>
      </p>
    );
  return (
    <p className="account">
      <span>
        {board.votesFrom
          ? `Tu cuenta es reciente. Podrás votar desde el ${day(board.votesFrom)}.`
          : "Vota todas las que te gusten. Puedes retirar un voto cuando quieras."}
      </span>
      <button type="button" disabled={busy} onClick={onSignOut}>
        Cerrar sesión{board.simulated && " del simulador"}
      </button>
    </p>
  );
}

function Proposal({
  item,
  online,
  canVote,
  onVote,
}: {
  item: BoardItem;
  online: boolean;
  canVote: boolean;
  onVote: () => void;
}) {
  return (
    <article aria-label={item.title}>
      {online && (
        <button
          type="button"
          className="vote"
          aria-pressed={item.mine}
          aria-label={item.mine ? "Retirar mi voto" : "Votar"}
          disabled={!canVote}
          onClick={onVote}
        >
          <strong>{item.votes}</strong>
          <span>{item.mine ? "Votada" : "Votar"}</span>
        </button>
      )}
      <div>
        <h3>{item.title}</h3>
        <p>{item.summary || "Quien la propone no ha escrito un resumen."}</p>
        <p className="meta">
          <span>
            {item.author}, {day(item.created)}
          </span>
          {item.checks && <span className={item.checks}>{CHECKS[item.checks]}</span>}
          {item.outdated > 0 && <span>Ha cambiado después de {plural(item.outdated, "voto", "votos")}</span>}
        </p>
        <details>
          <summary>Descripción completa</summary>
          <Description text={item.description} />
          <a href={pullUrl(item.number)} target="_blank" rel="noreferrer">
            Ver los cambios en GitHub
          </a>
        </details>
      </div>
    </article>
  );
}

/** Títulos y texto sin interpretar. La descripción la escribe cualquiera, así que no se convierte en HTML. */
function Description({ text }: { text: string }) {
  const blocks = text.split(/\n(?=#{1,6}\s)|(?<=^#{1,6}\s[^\n]*)\n/m).filter((block) => block.trim());
  return blocks.map((block, i) =>
    /^#{1,6}\s/.test(block) ? <h4 key={i}>{block.replace(/^#+\s+/, "")}</h4> : <p key={i}>{block.trim()}</p>,
  );
}

function Create() {
  const area = useRef<HTMLTextAreaElement>(null);
  const [idea, setIdea] = useState("");
  const [status, setStatus] = useState("");
  const prompt = agentPrompt(idea);
  async function copy() {
    let done = true;
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      area.current!.select();
      done = document.execCommand("copy");
    }
    setStatus(done ? "Copiado. Pégalo en tu agente." : "Selecciona el texto y cópialo a mano.");
  }
  return (
    <section aria-label="Crear una propuesta" className="create">
      <p>
        No hace falta saber programar. Tu agente de IA descarga el juego, hace el cambio contigo y lo publica
        como una pull request, que aparece aquí para que todos la voten. Necesitas un agente que pueda usar tu
        equipo, como Claude Code o Codex, y una cuenta de GitHub.
      </p>
      <label>
        ¿Qué te gustaría cambiar?
        <textarea
          rows={3}
          maxLength={2000}
          value={idea}
          placeholder="Por ejemplo, que llueva de vez en cuando. Si lo dejas vacío, el agente te lo preguntará."
          onChange={(e) => {
            setIdea(e.target.value);
            setStatus("");
          }}
        />
      </label>
      <div className="copy">
        <button type="button" className="primary" onClick={() => void copy()}>
          Copiar el prompt
        </button>
        <span role="status">{status}</span>
      </div>
      <label>
        Prompt para tu agente
        <textarea ref={area} readOnly rows={12} value={prompt} />
      </label>
      <p>
        La mayoría votará leyendo solo el título y el resumen. Antes de publicar, comprueba que explican qué
        se notará al jugar.
      </p>
    </section>
  );
}
