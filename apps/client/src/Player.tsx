import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  createHeadlessRenderer,
  createRenderer,
  emptyInput,
  isTypingTarget,
  KeyboardInput,
  loadHavok,
  type Renderer,
  type Runtime,
} from "@universe/engine";
import wasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";

import { createMovementStage } from "./game/movement";
import { loadSettings } from "./settings";

// El tablón se descarga al abrirlo. El juego arranca sin consultar la red.
const Proposals = lazy(() => import("./proposals/Proposals"));

let physics: ReturnType<typeof loadHavok> | undefined;

export function Player() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("Cargando el personaje…");
  // Steam devuelve a esta dirección después de iniciar sesión.
  const [open, setOpen] = useState(() => new URLSearchParams(location.search).has("community"));
  const paused = useRef(open);
  useEffect(() => {
    paused.current = open;
    if (!open) ref.current!.focus();
  }, [open]);
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has("community")) {
      url.searchParams.delete("community");
      history.replaceState(null, "", url);
    }
    const onKey = (e: KeyboardEvent) => {
      if (
        e.code === "KeyP" &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTypingTarget(e.target)
      )
        setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const canvas = ref.current!;
    const settings = loadSettings();
    let closed = false;
    let dispose: () => void = () => {};
    async function start() {
      const [havok, { default: human }] = await Promise.all([
        (physics ??= loadHavok({ locateFile: () => wasmUrl })),
        import("./assets/human.glb?inline"),
      ]);
      if (closed) return;
      const renderer: Renderer =
        new URLSearchParams(location.search).get("renderer") === "null"
          ? createHeadlessRenderer()
          : await createRenderer(canvas, { preferWebGPU: settings.renderer === "auto" });
      if (closed) return renderer.dispose();
      const input = new KeyboardInput(window);
      let runtime: Runtime | undefined;
      const resize = () => renderer.engine.resize();
      const cleanup = () => {
        window.removeEventListener("resize", resize);
        input.dispose();
        runtime?.dispose();
        renderer.dispose();
      };
      try {
        if (settings.resolution !== 1)
          renderer.engine.setHardwareScalingLevel(
            renderer.engine.getHardwareScalingLevel() / settings.resolution,
          );
        const stage = await createMovementStage(
          { renderer, havok, canvas, shadows: settings.shadows, atmosphere: settings.atmosphere },
          {
            read() {
              const actions = input.read();
              return paused.current ? emptyInput() : actions;
            },
          },
          human,
        );
        runtime = stage.runtime;
        if (closed) return cleanup();
        runtime.camera.setControls({ sensitivity: settings.cameraSensitivity, invertY: settings.invertY });
        runtime.scheduler.add({
          name: "movement:state",
          phase: "frame",
          update() {
            if (canvas.dataset.motion !== stage.motion.state) canvas.dataset.motion = stage.motion.state;
          },
        });
        canvas.dataset.renderer = renderer.backend;
        window.addEventListener("resize", resize);
        resize();
        runtime.start();
        dispose = cleanup;
        setStatus("");
      } catch (error) {
        cleanup();
        throw error;
      }
    }
    start().catch((error) => {
      if (!closed)
        setStatus(
          "No se pudo iniciar el personaje. " + (error instanceof Error ? error.message : String(error)),
        );
    });
    return () => {
      closed = true;
      dispose();
    };
  }, []);
  return (
    <main className="game">
      <canvas ref={ref} className="viewport" aria-label="Personaje en tercera persona" tabIndex={0} />
      {status && (
        <div role="status" className="loading" style={{ position: "relative" }}>
          {status}
        </div>
      )}
      <button type="button" className="proposals-open" aria-keyshortcuts="P" onClick={() => setOpen(true)}>
        Propuestas <kbd>P</kbd>
      </button>
      {open && (
        <Suspense fallback={null}>
          <Proposals onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </main>
  );
}
