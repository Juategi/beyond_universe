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
  /** Player settings (they do not change while inside the world). */
  settings: Settings;
  onExit: () => void;
}

type Status =
  | { kind: "loading" }
  | { kind: "running"; backend: RendererBackend }
  | { kind: "error"; message: string; hint?: string };

// Validation messages in English (zod is shared with the engine: same instance).
z.config(z.locales.en());

/** `?renderer=null`: engine without a GPU (NullEngine) to test the interface without graphics acceleration. */
const NULL_RENDERER =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("renderer") === "null";
let havokPromise: Promise<HavokModule> | null = null;
const getHavok = () => (havokPromise ??= loadHavok({ locateFile: () => havokWasmUrl }));

/** Game screen: runs a world and lets you edit it and save it locally. */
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
    persistent ? null : "No IndexedDB: anything you save will be lost when you close.",
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  /** The player closed the end-of-match screen to keep exploring. */
  const [matchDismissed, setMatchDismissed] = useState(false);
  /** Active engine, editor and plugins (state for rendering; the refs are used in event handlers). */
  const [session, setSession] = useState<{
    runtime: Runtime;
    editor: Editor;
    host: PluginHost;
    issues: ResolveIssue[];
  } | null>(null);
  const [, setPluginsVersion] = useState(0);
  /** After reloading the world for a plugin change, the editor must be marked as unsaved. */
  const unsavedAfterReload = useRef(false);
  /** Notice to show along with the loading ones after reloading the world. */
  const reloadNotice = useRef<string | null>(null);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  /** The world came from a template and can go back to its original version. */
  const [canReset, setCanReset] = useState(false);

  // 1. Load the latest saved revision (or the original version if it was never saved).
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
            `Could not read the saved world (${(err as Error).message}). Loading the original version.`,
          );
        return original;
      })
      .then(
        (loaded) => !cancelled && setDoc(loaded),
        (err: unknown) =>
          !cancelled &&
          setStatus({ kind: "error", message: `could not open the world (${(err as Error).message})` }),
      );
    return () => {
      cancelled = true;
    };
  }, [library, WORLD_ID]);

  // 2. Create the engine, world and editor for the current document.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      setStatus({ kind: "loading" });
      // Plugins load before the world: their components must be registered when it is read.
      const resolution = resolvePlugins(doc.plugins, PLUGIN_CATALOG, ENGINE_VERSION);
      // Of the Game Modes, only the one the world uses is loaded.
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
      // Drawing resolution: fewer pixels than the screen to gain speed.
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
      // Debug access in development: window.__universe.runtime / .editor / .host
      if (import.meta.env.DEV)
        (window as unknown as Record<string, unknown>).__universe = { runtime, editor, host };
      setEditorState(editor.state);
      const unsubscribe = editor.subscribe(setEditorState);
      setStatus({ kind: "running", backend: renderer.backend });
      const { orphaned, migrated } = runtime.loadReport;
      const failed = host.plugins().filter((p) => p.status === "failed");
      const pluginWarnings = resolution.issues.filter((i) => i.level === "warning");
      const messages = [
        migrated.length ? `${migrated.length} components migrated to the current version` : "",
        orphaned.length
          ? `${orphaned.length} components kept unused (missing plugin or unknown version)`
          : "",
        failed.length ? `Plugins that could not be loaded: ${failed.map((p) => p.id).join(", ")}` : "",
        pluginWarnings.length ? `Unavailable plugins: ${pluginWarnings.map((i) => i.id).join(", ")}` : "",
        host.match.status === "failed"
          ? `The Game Mode ${doc.gameMode} is not working: ${host.match.reason}`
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
        ...(gpu ? { hint: "This browser needs WebGPU or WebGL2 (you can choose WebGL2 in SETTINGS)." } : {}),
      });
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [doc]);

  // 3. Apply the mode (play / edit).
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
    () => !editorRef.current?.state.dirty || window.confirm("There are unsaved changes. Discard them?"),
    [],
  );

  const save = useCallback(async () => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    try {
      const info = await store.save(runtime.save());
      editorRef.current?.markSaved();
      setNotice(`Saved · revision ${info.revision}`);
    } catch (err) {
      setNotice(`Could not save: ${(err as Error).message}`);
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
        await store.save(next, `imported from ${file.name}`.slice(0, 80));
        reloadNotice.current =
          `Imported “${imported.name}” as a new revision of this world (the earlier ones are still in the history). ` +
          "To add it as a separate world, use “Import .world” in LOCAL WORLDS.";
        setDoc(next);
      } catch (err) {
        setNotice(`Could not import: ${(err as Error).message}`);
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
        setNotice(`Loaded revision ${revision}. Save to make it the latest.`);
      }
    },
    [store, confirmDiscard, WORLD_ID],
  );

  const resetWorld = useCallback(async () => {
    const name = runtimeRef.current?.meta.name;
    if (
      !window.confirm(
        `Go back to the original version of ${name ?? "this world"}? Saved revisions stay in the history.`,
      )
    )
      return;
    const original = await library.original(WORLD_ID, name);
    if (!original) return;
    // It stays unsaved: "Reset" does not create a revision until the player saves.
    unsavedAfterReload.current = true;
    reloadNotice.current = "Original version loaded. Save to create a revision with it.";
    setDoc(original);
  }, [library, WORLD_ID]);

  const loadRevisions = useCallback(() => store.revisions(WORLD_ID), [store, WORLD_ID]);

  /** Reloads the world with the current state modified (plugins, mode, rules). It stays unsaved. */
  const reloadWith = useCallback((change: (doc: WorldDocument) => WorldDocument, message: string) => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    unsavedAfterReload.current = true;
    reloadNotice.current = message;
    setMatchDismissed(false);
    setDoc(change(runtime.save()));
  }, []);

  /** Asks for confirmation if the undo history is going to be lost. */
  const confirmReload = useCallback(
    () =>
      !(editorRef.current?.state.canUndo ?? false) ||
      window.confirm(
        "The world will reload and keep the current changes, but the undo history will start over. Continue?",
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
          ? "Free mode. Save to keep the change."
          : `Game Mode ${id} enabled. Save to keep the change.`,
      ),
    [reloadWith],
  );

  const setRules = useCallback(
    (rules: Record<string, unknown>) =>
      reloadWith((current) => ({ ...current, rules }), "Rules applied: the match starts over."),
    [reloadWith],
  );

  /** Play again: reloads the world as it was opened (without the simulation state). */
  const restart = useCallback(() => {
    if (!confirmDiscard()) return;
    setMatchDismissed(false);
    setDoc((d) => (d ? { ...d } : d));
  }, [confirmDiscard]);

  /** Enables or removes a world plugin: reloads the world with the current state and the new lockfile. */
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
          ? `Plugin ${id} enabled in this world. Save to keep the change.`
          : `Plugin ${id} removed. Its data is kept; save to keep the change.`,
      ),
    [reloadWith],
  );

  const exit = useCallback(() => {
    if (confirmDiscard()) onExit();
  }, [confirmDiscard, onExit]);

  // Keyboard shortcuts.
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

  // Warn when closing the tab with unsaved changes.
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
      <canvas ref={canvasRef} className="viewport" tabIndex={0} aria-label="3D world" />
      <div
        className="hud"
        onClickCapture={(e) => {
          // Keep Space (jump) from pressing the last used button again.
          const button = (e.target as HTMLElement).closest("button");
          if (button) window.setTimeout(() => button.blur());
        }}
      >
        <div className="toolbar">
          <span className="world-name">{doc?.name.toUpperCase() ?? "…"}</span>
          <div className="segmented" role="group" aria-label="Mode">
            <button type="button" className={mode === "play" ? "active" : ""} onClick={() => setMode("play")}>
              PLAY
            </button>
            <button
              type="button"
              className={mode === "edit" ? "active" : ""}
              onClick={() => setMode("edit")}
              title="Tab"
            >
              EDIT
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
                Undo
              </button>
              <button
                type="button"
                disabled={!editorState?.canRedo}
                onClick={() => editor?.redo()}
                title="Ctrl+Y"
              >
                Redo
              </button>
            </div>
          )}
          <div className="group">
            <button type="button" disabled={!running} onClick={() => void save()} title="Ctrl+S">
              Save{dirty ? " •" : ""}
            </button>
            <button type="button" onClick={() => setHistoryOpen(true)}>
              History
            </button>
            <button type="button" disabled={!running} onClick={() => setPluginsOpen(true)}>
              Plugins
              {session ? ` (${session.host.plugins().filter((p) => p.status === "active").length})` : ""}
              {session?.host.plugins().some((p) => p.status !== "active") ? " !" : ""}
            </button>
            <button type="button" disabled={!running} onClick={exportWorld}>
              Export
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>
              Import
            </button>
            <button
              type="button"
              disabled={!running || !canReset}
              title={
                canReset
                  ? "Go back to the template's original version"
                  : "This world was imported: it has no original version. Use the history to go back."
              }
              onClick={() => void resetWorld()}
            >
              Reset
            </button>
          </div>
          <button type="button" className="hud-exit" onClick={exit}>
            ESC · MENU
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
        {status.kind === "loading" && <p className="hud-center">Loading the universe…</p>}
        {status.kind === "error" && (
          <p className="hud-center error" role="alert">
            Could not start the world: {status.message}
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
              ? "WASD / arrows · move   Space · jump   Shift · run   drag · camera   Tab · edit"
              : "Editing: the simulation is paused · Tab · play"}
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
