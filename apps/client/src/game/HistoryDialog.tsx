import type { WorldRevisionInfo } from "@universe/engine";
import { useEffect, useState } from "react";

interface Props {
  load: () => Promise<WorldRevisionInfo[]>;
  onPick: (revision: number) => void;
  onClose: () => void;
}

/** Saved revisions of the current world. Loading one does not delete the others. */
export function HistoryDialog({ load, onPick, onClose }: Props) {
  const [revisions, setRevisions] = useState<WorldRevisionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load().then(setRevisions, (err: unknown) => setError((err as Error).message));
  }, [load]);

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-label="Saved revisions" onClick={(e) => e.stopPropagation()}>
        <h2>Saved revisions</h2>
        {error && <p className="error">{error}</p>}
        {revisions === null && !error && <p className="muted">Loading…</p>}
        {revisions?.length === 0 && <p className="muted">This world has no saved revisions yet.</p>}
        <ul className="revisions">
          {revisions?.map((r, i) => (
            <li key={r.revision}>
              <span>
                <strong>#{r.revision}</strong> {new Date(r.savedAt).toLocaleString()} · {r.entities} entities
                {r.note ? ` · ${r.note}` : ""}
                {i === 0 ? " · latest" : ""}
              </span>
              <button type="button" onClick={() => onPick(r.revision)}>
                Load
              </button>
            </li>
          ))}
        </ul>
        <p className="help">
          The last 20 revisions are kept. Loading an old one and saving creates a new revision.
        </p>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
