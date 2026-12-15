import type { WorldRevisionInfo } from "@universe/engine";
import { useEffect, useState } from "react";

interface Props {
  load: () => Promise<WorldRevisionInfo[]>;
  onPick: (revision: number) => void;
  onClose: () => void;
}

/** Revisiones guardadas del mundo actual. Cargar una no borra las demás. */
export function HistoryDialog({ load, onPick, onClose }: Props) {
  const [revisions, setRevisions] = useState<WorldRevisionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load().then(setRevisions, (err: unknown) => setError((err as Error).message));
  }, [load]);

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-label="Revisiones guardadas"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Revisiones guardadas</h2>
        {error && <p className="error">{error}</p>}
        {revisions === null && !error && <p className="muted">Cargando…</p>}
        {revisions?.length === 0 && (
          <p className="muted">Todavía no hay revisiones guardadas de este mundo.</p>
        )}
        <ul className="revisions">
          {revisions?.map((r, i) => (
            <li key={r.revision}>
              <span>
                <strong>#{r.revision}</strong> {new Date(r.savedAt).toLocaleString()} · {r.entities} entidades
                {r.note ? ` · ${r.note}` : ""}
                {i === 0 ? " · última" : ""}
              </span>
              <button type="button" onClick={() => onPick(r.revision)}>
                Cargar
              </button>
            </li>
          ))}
        </ul>
        <p className="help">
          Se conservan las 20 últimas revisiones. Cargar una antigua y guardar crea una revisión nueva.
        </p>
        <button type="button" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </div>
  );
}
