import havokWasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import genesis from "@universe/worlds/genesis.world.json";
import {
  createRenderer,
  createRuntime,
  KeyboardInput,
  loadHavok,
  type RendererBackend,
  type Runtime,
} from "@universe/engine";
import { useEffect, useRef, useState } from "react";

interface Props {
  onExit: () => void;
}

type Status =
  { kind: "loading" } | { kind: "running"; backend: RendererBackend } | { kind: "error"; message: string };

/** Pantalla de juego: carga el motor, la física y el mundo genesis. */
export default function GameScreen({ onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<Runtime | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [stats, setStats] = useState({ fps: 0, ticks: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      const [renderer, havok] = await Promise.all([
        createRenderer(canvas),
        loadHavok({ locateFile: () => havokWasmUrl }),
      ]);
      if (cancelled) return renderer.dispose();
      const keyboard = new KeyboardInput(window);
      const runtime = createRuntime({ renderer, havok, world: genesis, canvas, input: keyboard });
      runtime.spawnPlayer();
      runtime.start();
      runtimeRef.current = runtime;
      setStatus({ kind: "running", backend: renderer.backend });
      canvas.focus();

      const onResize = () => renderer.engine.resize();
      window.addEventListener("resize", onResize);
      const statsTimer = window.setInterval(
        () => setStats({ fps: Math.round(runtime.fps), ticks: runtime.scheduler.tickCount }),
        500,
      );
      cleanup = () => {
        window.clearInterval(statsTimer);
        window.removeEventListener("resize", onResize);
        keyboard.dispose();
        runtime.dispose();
        renderer.dispose();
        runtimeRef.current = null;
      };
    })().catch((err: unknown) => {
      if (!cancelled) setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

  return (
    <div className="game">
      <canvas ref={canvasRef} className="viewport" tabIndex={0} aria-label="Mundo 3D" />
      <div className="hud">
        <div className="hud-top">
          <span className="world-name">GENESIS</span>
          <button type="button" className="hud-exit" onClick={onExit}>
            ESC · MENÚ
          </button>
        </div>
        {status.kind === "loading" && <p className="hud-center">Cargando el universo…</p>}
        {status.kind === "error" && (
          <p className="hud-center error" role="alert">
            No se pudo iniciar el mundo: {status.message}
            <br />
            Este navegador necesita WebGPU o WebGL2.
          </p>
        )}
        <div className="hud-bottom">
          <span>
            WASD / flechas · mover &nbsp; Espacio · saltar &nbsp; Shift · correr &nbsp; arrastrar · cámara
          </span>
          {status.kind === "running" && (
            <span>
              {status.backend} · {stats.fps} fps · tick {stats.ticks}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
