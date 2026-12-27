import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { getLocalStore } from "../game/store";
import type { LibraryEntry, LibraryListing } from "../library/library";
import { TEMPLATES } from "../library/templates";

interface Props {
  onPlay: (worldId: string) => void;
  onBack: () => void;
}

type Form =
  | { kind: "new"; name: string; template: string }
  | { kind: "rename" | "duplicate"; id: string; name: string };

const modeLabel = (gameMode: string) => (gameMode === "free" ? "free mode" : gameMode);

/** Local world selector: the worlds saved in this browser and the seed worlds. */
export function WorldsScreen({ onPlay, onBack }: Props) {
  const { library, persistent } = useMemo(() => getLocalStore(), []);
  const [listing, setListing] = useState<LibraryListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    persistent ? null : "No IndexedDB: the worlds you save will be lost when you close.",
  );
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(
    () =>
      library.list().then(
        (l) => {
          setListing(l);
          setError(null);
        },
        (err: unknown) => setError(`Could not read the saved worlds: ${(err as Error).message}`),
      ),
    [library],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Runs an action on the library, shows the result and reads the list again. */
  const run = useCallback(
    async (action: () => Promise<string | void>) => {
      setBusy(true);
      try {
        const message = await action();
        setNotice(message || null);
        setForm(null);
      } catch (err) {
        setNotice((err as Error).message);
      } finally {
        setBusy(false);
        await refresh();
      }
    },
    [refresh],
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.kind === "new")
      void run(async () => {
        const id = await library.create(form.template, form.name);
        return `World created: “${form.name.trim()}” (${id}).`;
      });
    else if (form.kind === "rename")
      void run(async () => {
        await library.rename(form.id, form.name);
        return "Name changed. The previous revision is still in the history.";
      });
    else
      void run(async () => {
        await library.duplicate(form.id, form.name);
        return `Copy created: “${form.name.trim()}”.`;
      });
  };

  const exportWorld = (entry: LibraryEntry) =>
    void run(async () => {
      const doc = await library.document(entry.id);
      const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${doc.id}.world`;
      a.click();
      URL.revokeObjectURL(url);
      return `Exported ${doc.id}.world.`;
    });

  const importFile = (file: File) =>
    void run(async () => {
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        throw new Error(`“${file.name}” is not a valid .world file (it is not JSON).`);
      }
      const id = await library.importWorld(raw, file.name);
      const doc = await library.document(id);
      return `Imported “${doc.name}” as a new world.`;
    });

  const purge = (entry: LibraryEntry) => {
    const ok = window.confirm(
      `Delete “${entry.name}” forever? This deletes all its revisions (${entry.revisions}) and cannot be undone. ` +
        "To keep a copy, export it first.",
    );
    if (ok)
      void run(async () => {
        await library.purge(entry.id);
        return `“${entry.name}” permanently deleted.`;
      });
  };

  const formFor = (id: string) => (form && form.kind !== "new" && form.id === id ? form : null);

  return (
    <section className="worlds" aria-label="Local worlds">
      <div className="worlds-head">
        <h2>LOCAL WORLDS</h2>
        <div className="group">
          <button
            type="button"
            disabled={busy}
            onClick={() => setForm({ kind: "new", name: "", template: TEMPLATES[0]!.id })}
          >
            New world
          </button>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
            Import .world
          </button>
          <button type="button" className="back" onClick={onBack}>
            Back · Esc
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".world,.json,application/json"
          hidden
          aria-label=".world file to import"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) importFile(file);
          }}
        />
      </div>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {form?.kind === "new" && (
        <form className="world-form" onSubmit={submit} aria-label="New world">
          <label className="setting">
            <span>Name</span>
            <input
              autoFocus
              maxLength={64}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="setting">
            <span>Template</span>
            <select value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })}>
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.description}
                </option>
              ))}
            </select>
          </label>
          <div className="group">
            <button type="submit" disabled={busy}>
              Create
            </button>
            <button type="button" onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {listing === null && !error && <p className="muted">Loading worlds…</p>}
      <ul className="world-list">
        {listing?.worlds.map((w) => {
          const edit = formFor(w.id);
          return (
            <li key={w.id} className="world-row" aria-label={w.name}>
              <div className="world-info">
                <strong>{w.name}</strong> <span className="badge">{modeLabel(w.gameMode)}</span>
                <p className="muted">
                  {w.saved
                    ? `${w.revisions} ${w.revisions === 1 ? "revision" : "revisions"} · saved ${new Date(w.savedAt!).toLocaleString()}`
                    : "original · not saved"}
                  {w.description ? ` · ${w.description}` : ""}
                </p>
                {w.error && <p className="error">Could not read the latest revision: {w.error}</p>}
              </div>
              {edit ? (
                <form
                  className="world-form inline"
                  onSubmit={submit}
                  aria-label={edit.kind === "rename" ? "Rename" : "Duplicate"}
                >
                  <label className="setting">
                    <span>{edit.kind === "rename" ? "New name" : "Name of the copy"}</span>
                    <input
                      autoFocus
                      maxLength={64}
                      value={edit.name}
                      onChange={(e) => setForm({ ...edit, name: e.target.value })}
                    />
                  </label>
                  <div className="group">
                    <button type="submit" disabled={busy}>
                      {edit.kind === "rename" ? "Rename" : "Duplicate"}
                    </button>
                    <button type="button" onClick={() => setForm(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="group world-actions">
                  <button type="button" className="primary" disabled={busy} onClick={() => onPlay(w.id)}>
                    PLAY
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setForm({ kind: "rename", id: w.id, name: w.name })}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setForm({ kind: "duplicate", id: w.id, name: `${w.name} (copy)` })}
                  >
                    Duplicate
                  </button>
                  <button type="button" disabled={busy} onClick={() => exportWorld(w)}>
                    Export
                  </button>
                  {w.saved && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await library.trash(w.id);
                          return `“${w.name}” is in the trash. You can restore it from there.`;
                        })
                      }
                    >
                      Trash
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {listing && listing.trash.length > 0 && (
        <details className="trash">
          <summary>Trash ({listing.trash.length})</summary>
          <p className="muted">
            Worlds in the trash stay saved with all their revisions until you delete them.
          </p>
          <ul className="world-list">
            {listing.trash.map((w) => (
              <li key={w.id} className="world-row" aria-label={w.name}>
                <div className="world-info">
                  <strong>{w.name}</strong> <span className="badge">{modeLabel(w.gameMode)}</span>
                  <p className="muted">
                    {w.revisions} {w.revisions === 1 ? "revision" : "revisions"} · in the trash since{" "}
                    {new Date(w.trashedAt!).toLocaleString()}
                  </p>
                </div>
                <div className="group world-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await library.restore(w.id);
                        return `“${w.name}” restored.`;
                      })
                    }
                  >
                    Restore
                  </button>
                  <button type="button" disabled={busy} onClick={() => exportWorld(w)}>
                    Export
                  </button>
                  <button type="button" className="danger" disabled={busy} onClick={() => purge(w)}>
                    Delete forever
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
