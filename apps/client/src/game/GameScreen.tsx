import havokWasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import {
  createCoreRegistry,
  createHeadlessRenderer,
  createRenderer,
  createRuntime,
  Editor,
  ENGINE_VERSION,
  isTypingTarget,
  KeyboardInput,
  loadHavok,
  parseWorldDocument,
  type EditorState,
  type HavokModule,
  type RendererBackend,
  type Runtime,
  type RuntimeMode,
  type WorldDocument,
} from "@universe/engine";
import { PluginHost, resolvePlugins, type ResolveIssue } from "@universe/plugin-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { EditorPanel } from "./EditorPanel";
import { HistoryDialog } from "./HistoryDialog";
import { createBrowserSandbox, PLUGIN_CATALOG } from "./plugins";
import { PluginsDialog } from "./PluginsDialog";
import { MatchOverlay, PluginHud, type SimClock } from "./PluginUi";
import type { Settings } from "../settings";
import { getLocalStore } from "./store";

interface Props {
  worldId: string;
  /** Ajustes del jugador (no cambian mientras se está dentro del mundo). */
  settings: Settings;
  onExit: () => void;
}

type Status =
  | { kind: "loading" }
  | { kind: "running"; backend: RendererBackend }
  | { kind: "error"; message: string; hint?: string };

// Mensajes de validación en español (zod se comparte con el motor: misma instancia).
z.config(z.locales.es());

/** `?renderer=null`: motor sin GPU (NullEngine) para probar la interfaz en entornos sin aceleración gráfica. */
const NULL_RENDERER =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("renderer") === "null";
let havokPromise: Promise<HavokModule> | null = null;
const getHavok = () => (havokPromise ??= loadHavok({ locateFile: () => havokWasmUrl }));

/** Pantalla de juego: ejecuta un mundo, permite editarlo y guardarlo en local. */
export default function GameScreen({ worldId: WORLD_ID, settings, onExit }: Props) {
  const { store, library, persistent } = useMemo(() => getLocalStore(), []);
  const settingsRef = useRef(settings);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<Runtime | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [doc, setDoc] = useState<WorldDocument | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [mode, setMode] = useState<RuntimeMode>("play");
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const [stats, setStats] = useState({ fps: 0, ticks: 0 });
  const [notice, setNotice] = useState<string | null>(
    persistent ? null : "Sin IndexedDB: lo que guardes se perderá al cerrar.",
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  /** El jugador cerró la pantalla de fin de partida para seguir explorando. */
  const [matchDismissed, setMatchDismissed] = useState(false);
  /** Motor, editor y plugins activos (estado para el render; las refs se usan en manejadores de eventos). */
  const [session, setSession] = useState<{
    runtime: Runtime;
    editor: Editor;
    host: PluginHost;
    issues: ResolveIssue[];
  } | null>(null);
  const [, setPluginsVersion] = useState(0);
  /** Tras recargar el mundo por un cambio de plugins, el editor debe marcarse como no guardado. */
  const unsavedAfterReload = useRef(false);
  /** Aviso que debe mostrarse junto a los de carga tras recargar el mundo. */
  const reloadNotice = useRef<string | null>(null);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  /** El mundo salió de una plantilla y se puede volver a su versión original. */
  const [canReset, setCanReset] = useState(false);

  // 1. Cargar la última revisión guardada (o la versión original si nunca se ha guardado).
  useEffect(() => {
    let cancelled = false;
    void library.original(WORLD_ID).then((o) => !cancelled && setCanReset(o !== null));
    library
      .document(WORLD_ID)
      .catch(async (err: unknown) => {
        const original = await library.original(WORLD_ID);
        if (!original) throw err;
        if (!cancelled)
          setNotice(
            `No se pudo leer el mundo guardado (${(err as Error).message}). Se carga la versión original.`,
          );
        return original;
      })
      .then(
        (loaded) => !cancelled && setDoc(loaded),
        (err: unknown) =>
          !cancelled &&
          setStatus({ kind: "error", message: `no se pudo abrir el mundo (${(err as Error).message})` }),
      );
    return () => {
      cancelled = true;
    };
  }, [library, WORLD_ID]);

  // 2. Crear motor, mundo y editor para el documento actual.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      setStatus({ kind: "loading" });
      // Los plugins se cargan antes que el mundo: sus componentes deben estar registrados al leerlo.
      const resolution = resolvePlugins(doc.plugins, PLUGIN_CATALOG, ENGINE_VERSION);
      // De los Game Modes solo se carga el que usa el mundo.
      const toLoad = resolution.load.filter(
        (s) => s.manifest.kind !== "gamemode" || s.manifest.id === doc.gameMode,
      );
      const host = new PluginHost({
        createSandbox: createBrowserSandbox,
        onBroadcast: (plugin, message) => setNotice(plugin + " · " + message),
        onChange: () => setPluginsVersion((v) => v + 1),
        ...(doc.gameMode !== "free" ? { gameMode: { id: doc.gameMode, rules: doc.rules } } : {}),
      });
      const prefs = settingsRef.current;
      const [renderer, havok] = await Promise.all([
        NULL_RENDERER
          ? Promise.resolve(createHeadlessRenderer())
          : createRenderer(canvas, { preferWebGPU: prefs.renderer === "auto" }).catch((err: unknown) => {
              throw Object.assign(err instanceof Error ? err : new Error(String(err)), { gpu: true });
            }),
        getHavok(),
        host.load(toLoad),
      ]);
      if (cancelled) {
        host.dispose();
        return renderer.dispose();
      }
      // Resolución de dibujo: menos píxeles que la pantalla para ganar velocidad.
      if (prefs.resolution !== 1)
        renderer.engine.setHardwareScalingLevel(renderer.engine.getHardwareScalingLevel() / prefs.resolution);
      const registry = createCoreRegistry();
      host.registerComponents(registry);
      const keyboard = new KeyboardInput(window);
      const runtime = createRuntime({
        renderer,
        shadows: prefs.shadows,
        atmosphere: prefs.atmosphere,
        havok,
        world: { ...doc, plugins: resolution.lock },
        canvas,
        input: keyboard,
        registry,
      });
      host.attach(runtime);
      runtime.camera.setControls({ sensitivity: prefs.cameraSensitivity, invertY: prefs.invertY });
      const editor = new Editor(runtime, { canvas });
      if (unsavedAfterReload.current) {
        unsavedAfterReload.current = false;
        editor.markUnsaved();
      }
      runtime.spawnPlayer();
      runtime.setMode(modeRef.current);
      if (modeRef.current === "edit") editor.enable();
      runtime.start();
      runtimeRef.current = runtime;
      editorRef.current = editor;
      setSession({ runtime, editor, host, issues: resolution.issues });
      // Acceso de depuración en desarrollo: window.__universe.runtime / .editor / .host
      if (import.meta.env.DEV)
        (window as unknown as Record<string, unknown>).__universe = { runtime, editor, host };
      setEditorState(editor.state);
      const unsubscribe = editor.subscribe(setEditorState);
      setStatus({ kind: "running", backend: renderer.backend });
      const { orphaned, migrated } = runtime.loadReport;
      const failed = host.plugins().filter((p) => p.status === "failed");
      const pluginWarnings = resolution.issues.filter((i) => i.level === "warning");
      const messages = [
        migrated.length ? `${migrated.length} componentes migrados a la versión actual` : "",
        orphaned.length
          ? `${orphaned.length} componentes conservados sin usar (plugin ausente o versión desconocida)`
          : "",
        failed.length ? `Plugins que no se pudieron cargar: ${failed.map((p) => p.id).join(", ")}` : "",
        pluginWarnings.length ? `Plugins no disponibles: ${pluginWarnings.map((i) => i.id).join(", ")}` : "",
        host.match.status === "failed"
          ? `El Game Mode ${doc.gameMode} no funciona: ${host.match.reason}`
          : "",
      ].filter(Boolean);
      if (reloadNotice.current) messages.unshift(reloadNotice.current);
      reloadNotice.current = null;
      if (messages.length) setNotice(messages.join(" · "));

      const onResize = () => renderer.engine.resize();
      window.addEventListener("resize", onResize);
      const statsTimer = window.setInterval(
        () => setStats({ fps: Math.round(runtime.fps), ticks: runtime.scheduler.tickCount }),
        500,
      );
      cleanup = () => {
        window.clearInterval(statsTimer);
        window.removeEventListener("resize", onResize);
        unsubscribe();
        editor.dispose();
        keyboard.dispose();
        host.dispose();
        runtime.dispose();
        renderer.dispose();
        runtimeRef.current = editorRef.current = null;
        setSession(null);
      };
    })().catch((err: unknown) => {
      if (cancelled) return;
      const gpu = typeof err === "object" && err !== null && "gpu" in err;
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : String(err),
        ...(gpu
          ? { hint: "Este navegador necesita WebGPU o WebGL2 (puedes elegir WebGL2 en SETTINGS)." }
          : {}),
      });
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [doc]);

  // 3. Aplicar el modo (jugar / editar).
  useEffect(() => {
    if (!session) return;
    const { runtime, editor } = session;
    runtime.setMode(mode);
    if (mode === "edit") editor.enable();
    else {
      editor.select(null);
      editor.disable();
    }
  }, [mode, session]);

  const dirty = editorState?.dirty ?? false;
  const confirmDiscard = useCallback(
    () => !editorRef.current?.state.dirty || window.confirm("Hay cambios sin guardar. ¿Descartarlos?"),
    [],
  );

  const save = useCallback(async () => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    try {
      const info = await store.save(runtime.save());
      editorRef.current?.markSaved();
      setNotice(`Guardado · revisión ${info.revision}`);
    } catch (err) {
      setNotice(`Error al guardar: ${(err as Error).message}`);
    }
  }, [store]);

  const exportWorld = useCallback(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const data = runtime.save();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.id}.world`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const importWorld = useCallback(
    async (file: File) => {
      if (!confirmDiscard()) return;
      try {
        const imported = parseWorldDocument(JSON.parse(await file.text()));
        const next = { ...imported, id: WORLD_ID };
        await store.save(next, `importado de ${file.name}`.slice(0, 80));
        reloadNotice.current =
          `Importado «${imported.name}» como nueva revisión de este mundo (las anteriores siguen en el historial). ` +
          "Para añadirlo como mundo aparte, usa «Importar .world» en MUNDOS LOCALES.";
        setDoc(next);
      } catch (err) {
        setNotice(`No se pudo importar: ${(err as Error).message}`);
      }
    },
    [store, confirmDiscard, WORLD_ID],
  );

  const loadRevision = useCallback(
    async (revision: number) => {
      if (!confirmDiscard()) return;
      const loaded = await store.load(WORLD_ID, revision);
      setHistoryOpen(false);
      if (loaded) {
        setDoc(loaded);
        setNotice(`Cargada la revisión ${revision}. Guarda para convertirla en la última.`);
      }
    },
    [store, confirmDiscard, WORLD_ID],
  );

  const resetWorld = useCallback(async () => {
    const name = runtimeRef.current?.meta.name;
    if (
      !window.confirm(
        `¿Volver a la versión original de ${name ?? "este mundo"}? Las revisiones guardadas se conservan en el historial.`,
      )
    )
      return;
    const original = await library.original(WORLD_ID, name);
    if (!original) return;
    // Queda como no guardado: «Restablecer» no crea una revisión hasta que el jugador guarda.
    unsavedAfterReload.current = true;
    reloadNotice.current = "Versión original cargada. Guarda para crear una revisión con ella.";
    setDoc(original);
  }, [library, WORLD_ID]);

  const loadRevisions = useCallback(() => store.revisions(WORLD_ID), [store, WORLD_ID]);

  /** Recarga el mundo con el estado actual modificado (plugins, modo, reglas). Queda como no guardado. */
  const reloadWith = useCallback((change: (doc: WorldDocument) => WorldDocument, message: string) => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    unsavedAfterReload.current = true;
    reloadNotice.current = message;
    setMatchDismissed(false);
    setDoc(change(runtime.save()));
  }, []);

  /** Pide confirmación si se va a perder el historial de deshacer. */
  const confirmReload = useCallback(
    () =>
      !(editorRef.current?.state.canUndo ?? false) ||
      window.confirm(
        "Se recargará el mundo conservando los cambios actuales, pero el historial de deshacer empezará de cero. ¿Seguir?",
      ),
    [],
  );

  const setGameMode = useCallback(
    (id: string) =>
      reloadWith(
        (current) => {
          const plugins = { ...current.plugins };
          const old = PLUGIN_CATALOG.find((c) => c.manifest.id === current.gameMode);
          if (old?.manifest.kind === "gamemode") delete plugins[old.manifest.id];
          const entry = PLUGIN_CATALOG.find((c) => c.manifest.id === id);
          if (entry) plugins[id] = entry.manifest.version;
          return { ...current, gameMode: entry ? id : "free", rules: {}, plugins };
        },
        id === "free"
          ? "Modo libre. Guarda para conservar el cambio."
          : `Game Mode ${id} activado. Guarda para conservar el cambio.`,
      ),
    [reloadWith],
  );

  const setRules = useCallback(
    (rules: Record<string, unknown>) =>
      reloadWith((current) => ({ ...current, rules }), "Reglas aplicadas: la partida empieza de nuevo."),
    [reloadWith],
  );

  /** Repetir la partida: vuelve a cargar el mundo tal como se abrió (sin el estado de la simulación). */
  const restart = useCallback(() => {
    if (!confirmDiscard()) return;
    setMatchDismissed(false);
    setDoc((d) => (d ? { ...d } : d));
  }, [confirmDiscard]);

  /** Activa o quita un plugin del mundo: recarga el mundo con el estado actual y el nuevo lockfile. */
  const togglePlugin = useCallback(
    (id: string, enable: boolean) =>
      reloadWith(
        (current) => {
          const plugins = { ...current.plugins };
          const entry = PLUGIN_CATALOG.find((c) => c.manifest.id === id);
          if (enable && entry) plugins[id] = entry.manifest.version;
          else delete plugins[id];
          return { ...current, plugins };
        },
        enable
          ? `Plugin ${id} activado en este mundo. Guarda para conservar el cambio.`
          : `Plugin ${id} quitado. Sus datos se conservan; guarda para conservar el cambio.`,
      ),
    [reloadWith],
  );

  const exit = useCallback(() => {
    if (confirmDiscard()) onExit();
  }, [confirmDiscard, onExit]);

  // Atajos de teclado.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || historyOpen || pluginsOpen) return;
      const editor = editorRef.current;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.code === "Tab") {
        e.preventDefault();
        setMode((m) => (m === "play" ? "edit" : "play"));
      } else if (ctrl && e.code === "KeyS") {
        e.preventDefault();
        void save();
      } else if (e.code === "Escape") {
        if (modeRef.current === "edit" && editor?.state.selected !== null) editor?.select(null);
        else exit();
      } else if (modeRef.current === "edit" && editor) {
        if (ctrl && e.code === "KeyZ") {
          e.preventDefault();
          if (e.shiftKey) editor.redo();
          else editor.undo();
        } else if (ctrl && e.code === "KeyY") {
          e.preventDefault();
          editor.redo();
        } else if (ctrl && e.code === "KeyD") {
          e.preventDefault();
          editor.duplicate();
        } else if (e.code === "Delete" || e.code === "Backspace") editor.remove();
        else if (e.code === "Digit1") editor.setGizmo("position");
        else if (e.code === "Digit2") editor.setGizmo("rotation");
        else if (e.code === "Digit3") editor.setGizmo("scale");
        else if (e.code === "KeyF") editor.focusSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, exit, historyOpen, pluginsOpen]);

  // Avisar al cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const running = status.kind === "running";
  const editor = session?.editor;
  const clock: SimClock | null = useMemo(
    () =>
      session
        ? { tick: () => session.runtime.scheduler.tickCount, fixedDt: session.runtime.scheduler.fixedDt }
        : null,
    [session],
  );
  const pluginUi = session?.host.ui() ?? [];
  const match = session?.host.match;
  const sendUiAction = useCallback(
    (pluginId: string, action: string) => session?.host.uiAction(pluginId, action),
    [session],
  );

  return (
    <div className={`game mode-${mode}`}>
      <canvas ref={canvasRef} className="viewport" tabIndex={0} aria-label="Mundo 3D" />
      <div
        className="hud"
        onClickCapture={(e) => {
          // Que Espacio (saltar) no vuelva a pulsar el último botón usado.
          const button = (e.target as HTMLElement).closest("button");
          if (button) window.setTimeout(() => button.blur());
        }}
      >
        <div className="toolbar">
          <span className="world-name">{doc?.name.toUpperCase() ?? "…"}</span>
          <div className="segmented" role="group" aria-label="Modo">
            <button type="button" className={mode === "play" ? "active" : ""} onClick={() => setMode("play")}>
              JUGAR
            </button>
            <button
              type="button"
              className={mode === "edit" ? "active" : ""}
              onClick={() => setMode("edit")}
              title="Tab"
            >
              EDITAR
            </button>
          </div>
          {mode === "edit" && (
            <div className="group">
              <button
                type="button"
                disabled={!editorState?.canUndo}
                onClick={() => editor?.undo()}
                title="Ctrl+Z"
              >
                Deshacer
              </button>
              <button
                type="button"
                disabled={!editorState?.canRedo}
                onClick={() => editor?.redo()}
                title="Ctrl+Y"
              >
                Rehacer
              </button>
            </div>
          )}
          <div className="group">
            <button type="button" disabled={!running} onClick={() => void save()} title="Ctrl+S">
              Guardar{dirty ? " •" : ""}
            </button>
            <button type="button" onClick={() => setHistoryOpen(true)}>
              Historial
            </button>
            <button type="button" disabled={!running} onClick={() => setPluginsOpen(true)}>
              Plugins
              {session ? ` (${session.host.plugins().filter((p) => p.status === "active").length})` : ""}
              {session?.host.plugins().some((p) => p.status !== "active") ? " !" : ""}
            </button>
            <button type="button" disabled={!running} onClick={exportWorld}>
              Exportar
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>
              Importar
            </button>
            <button
              type="button"
              disabled={!running || !canReset}
              title={
                canReset
                  ? "Volver a la versión original de la plantilla"
                  : "Este mundo se importó: no tiene versión original. Usa el historial para volver atrás."
              }
              onClick={() => void resetWorld()}
            >
              Restablecer
            </button>
          </div>
          <button type="button" className="hud-exit" onClick={exit}>
            ESC · MENÚ
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".world,.json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importWorld(file);
            }}
          />
        </div>

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {status.kind === "loading" && <p className="hud-center">Cargando el universo…</p>}
        {status.kind === "error" && (
          <p className="hud-center error" role="alert">
            No se pudo iniciar el mundo: {status.message}
            {status.hint && (
              <>
                <br />
                {status.hint}
              </>
            )}
          </p>
        )}

        {mode === "edit" && running && session && editorState && (
          <EditorPanel
            editor={session.editor}
            world={session.runtime.world}
            state={editorState}
            host={session.host}
          />
        )}

        {mode === "play" && running && clock && (
          <PluginHud items={pluginUi} clock={clock} onAction={sendUiAction} />
        )}
        {mode === "play" && running && clock && match && !matchDismissed && (
          <MatchOverlay
            items={pluginUi}
            match={match}
            clock={clock}
            onAction={sendUiAction}
            onRestart={restart}
            onDismiss={() => setMatchDismissed(true)}
            onExit={exit}
          />
        )}

        <div className="hud-bottom">
          <span>
            {match?.mode ? `${match.mode} · ` : ""}
            {mode === "play"
              ? "WASD / flechas · mover   Espacio · saltar   Shift · correr   arrastrar · cámara   Tab · editar"
              : "Edición: la simulación está en pausa · Tab · jugar"}
          </span>
          {running && settings.showStats && (
            <span>
              {status.backend} · {stats.fps} fps · tick {stats.ticks}
            </span>
          )}
        </div>
      </div>
      {pluginsOpen && session && (
        <PluginsDialog
          host={session.host}
          lock={session.runtime.meta.plugins}
          gameMode={session.runtime.meta.gameMode}
          rules={session.runtime.meta.rules}
          issues={session.issues}
          onToggle={(id, enable) => {
            setPluginsOpen(false);
            if (confirmReload()) togglePlugin(id, enable);
          }}
          onSetMode={(id) => {
            setPluginsOpen(false);
            if (confirmReload()) setGameMode(id);
          }}
          onSetRules={(rules) => {
            setPluginsOpen(false);
            if (confirmReload()) setRules(rules);
          }}
          onClose={() => setPluginsOpen(false)}
        />
      )}
      {historyOpen && (
        <HistoryDialog
          load={loadRevisions}
          onPick={(r) => void loadRevision(r)}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
}
