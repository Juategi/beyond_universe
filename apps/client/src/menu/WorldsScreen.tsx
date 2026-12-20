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

const modeLabel = (gameMode: string) => (gameMode === "free" ? "modo libre" : gameMode);

/** Selector de mundos locales: los mundos guardados en este navegador y los mundos semilla. */
export function WorldsScreen({ onPlay, onBack }: Props) {
  const { library, persistent } = useMemo(() => getLocalStore(), []);
  const [listing, setListing] = useState<LibraryListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    persistent ? null : "Sin IndexedDB: los mundos que guardes se perderán al cerrar.",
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
        (err: unknown) => setError(`No se pudieron leer los mundos guardados: ${(err as Error).message}`),
      ),
    [library],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Ejecuta una acción sobre la biblioteca, muestra el resultado y vuelve a leer la lista. */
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
        return `Mundo creado: «${form.name.trim()}» (${id}).`;
      });
    else if (form.kind === "rename")
      void run(async () => {
        await library.rename(form.id, form.name);
        return "Nombre cambiado. La revisión anterior sigue en el historial.";
      });
    else
      void run(async () => {
        await library.duplicate(form.id, form.name);
        return `Copia creada: «${form.name.trim()}».`;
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
      return `Exportado ${doc.id}.world.`;
    });

  const importFile = (file: File) =>
    void run(async () => {
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        throw new Error(`«${file.name}» no es un archivo .world válido (no es JSON).`);
      }
      const id = await library.importWorld(raw, file.name);
      const doc = await library.document(id);
      return `Importado «${doc.name}» como mundo nuevo.`;
    });

  const purge = (entry: LibraryEntry) => {
    const ok = window.confirm(
      `¿Eliminar «${entry.name}» para siempre? Se borrarán sus ${entry.revisions} revisiones y no se puede deshacer. ` +
        "Si quieres conservar una copia, expórtalo antes.",
    );
    if (ok)
      void run(async () => {
        await library.purge(entry.id);
        return `«${entry.name}» eliminado definitivamente.`;
      });
  };

  const formFor = (id: string) => (form && form.kind !== "new" && form.id === id ? form : null);

  return (
    <section className="worlds" aria-label="Mundos locales">
      <div className="worlds-head">
        <h2>MUNDOS LOCALES</h2>
        <div className="group">
          <button
            type="button"
            disabled={busy}
            onClick={() => setForm({ kind: "new", name: "", template: TEMPLATES[0]!.id })}
          >
            Nuevo mundo
          </button>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
            Importar .world
          </button>
          <button type="button" className="back" onClick={onBack}>
            Volver · Esc
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".world,.json,application/json"
          hidden
          aria-label="Archivo .world para importar"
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
        <form className="world-form" onSubmit={submit} aria-label="Nuevo mundo">
          <label className="setting">
            <span>Nombre</span>
            <input
              autoFocus
              maxLength={64}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="setting">
            <span>Plantilla</span>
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
              Crear
            </button>
            <button type="button" onClick={() => setForm(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {listing === null && !error && <p className="muted">Cargando mundos…</p>}
      <ul className="world-list">
        {listing?.worlds.map((w) => {
          const edit = formFor(w.id);
          return (
            <li key={w.id} className="world-row" aria-label={w.name}>
              <div className="world-info">
                <strong>{w.name}</strong> <span className="badge">{modeLabel(w.gameMode)}</span>
                <p className="muted">
                  {w.saved
                    ? `${w.revisions} ${w.revisions === 1 ? "revisión" : "revisiones"} · guardado ${new Date(w.savedAt!).toLocaleString()}`
                    : "original · sin guardar"}
                  {w.description ? ` · ${w.description}` : ""}
                </p>
                {w.error && <p className="error">No se pudo leer la última revisión: {w.error}</p>}
              </div>
              {edit ? (
                <form
                  className="world-form inline"
                  onSubmit={submit}
                  aria-label={edit.kind === "rename" ? "Renombrar" : "Duplicar"}
                >
                  <label className="setting">
                    <span>{edit.kind === "rename" ? "Nuevo nombre" : "Nombre de la copia"}</span>
                    <input
                      autoFocus
                      maxLength={64}
                      value={edit.name}
                      onChange={(e) => setForm({ ...edit, name: e.target.value })}
                    />
                  </label>
                  <div className="group">
                    <button type="submit" disabled={busy}>
                      {edit.kind === "rename" ? "Renombrar" : "Duplicar"}
                    </button>
                    <button type="button" onClick={() => setForm(null)}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <div className="group world-actions">
                  <button type="button" className="primary" disabled={busy} onClick={() => onPlay(w.id)}>
                    JUGAR
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setForm({ kind: "rename", id: w.id, name: w.name })}
                  >
                    Renombrar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setForm({ kind: "duplicate", id: w.id, name: `${w.name} (copia)` })}
                  >
                    Duplicar
                  </button>
                  <button type="button" disabled={busy} onClick={() => exportWorld(w)}>
                    Exportar
                  </button>
                  {w.saved && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await library.trash(w.id);
                          return `«${w.name}» está en la papelera. Puedes restaurarlo desde allí.`;
                        })
                      }
                    >
                      Papelera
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
          <summary>Papelera ({listing.trash.length})</summary>
          <p className="muted">
            Los mundos de la papelera siguen guardados con todas sus revisiones hasta que los elimines.
          </p>
          <ul className="world-list">
            {listing.trash.map((w) => (
              <li key={w.id} className="world-row" aria-label={w.name}>
                <div className="world-info">
                  <strong>{w.name}</strong> <span className="badge">{modeLabel(w.gameMode)}</span>
                  <p className="muted">
                    {w.revisions} {w.revisions === 1 ? "revisión" : "revisiones"} · en la papelera desde{" "}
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
                        return `«${w.name}» restaurado.`;
                      })
                    }
                  >
                    Restaurar
                  </button>
                  <button type="button" disabled={busy} onClick={() => exportWorld(w)}>
                    Exportar
                  </button>
                  <button type="button" className="danger" disabled={busy} onClick={() => purge(w)}>
                    Eliminar para siempre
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
