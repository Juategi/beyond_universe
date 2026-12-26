import { useEffect, useMemo, useRef, useState } from "react";
import { broadcastSchema } from "@universe/plugin-runtime";
import { Client, type Room } from "@colyseus/sdk";
import havokUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import {
  createHeadlessRenderer,
  createRenderer,
  createRuntime,
  KeyboardInput,
  loadHavok,
  type Renderer,
  type Runtime,
} from "@universe/engine";
import { PROTOCOL_VERSION, seatSchema, type ServerInfo } from "@universe/protocol";
import { z } from "zod";
import type { Settings } from "../settings";
import { MatchOverlay, PluginHud } from "./PluginUi";
import { Replica, stateSchema, type Frame } from "./network";

interface Props {
  address: string;
  info: ServerInfo;
  password: string;
  settings: Settings;
  exit: () => void;
}

export default function NetworkGame({ address, info, password, settings, exit }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const room = useRef<Room | null>(null);
  const tick = useRef(0);
  const clock = useMemo(() => ({ tick: () => tick.current, fixedDt: 1 / 60 }), []);
  const [state, show] = useState<Frame | null>(null);
  const [error, setError] = useState("");
  const [announcement, announce] = useState("");
  const [notice, setNotice] = useState("");
  const [dismissed, dismiss] = useState(false);
  const [command, setCommand] = useState("");
  useEffect(() => {
    const target = canvas.current!;
    const controller = new AbortController();
    const signal = controller.signal;
    let renderer: Renderer | undefined, runtime: Runtime | undefined, keyboard: KeyboardInput | undefined;
    let hide: number | undefined;
    let connection: Room | undefined;
    const resize = () => renderer?.engine.resize();
    const stop = () => {
      controller.abort();
      window.clearTimeout(hide);
      window.removeEventListener("resize", resize);
      keyboard?.dispose();
      runtime?.dispose();
      renderer?.dispose();
      if (connection) void connection.leave();
      room.current = null;
    };
    const fail = (message: string) => {
      if (!signal.aborted) {
        stop();
        setError(message);
      }
    };
    async function connect() {
      const havok = await loadHavok({ locateFile: () => havokUrl });
      if (signal.aborted) return;
      renderer =
        new URLSearchParams(location.search).get("renderer") === "null"
          ? createHeadlessRenderer()
          : await createRenderer(target, { preferWebGPU: settings.renderer === "auto" });
      if (signal.aborted) return renderer.dispose();
      if (settings.resolution !== 1)
        renderer.engine.setHardwareScalingLevel(
          renderer.engine.getHardwareScalingLevel() / settings.resolution,
        );
      let token: string | undefined;
      if (info.auth === "steam") {
        const r = await fetch("/api/identity", {
          method: "POST",
          headers: { "X-Universe": "1", "Content-Type": "application/json" },
          body: JSON.stringify({ server: address }),
          signal,
        });
        if (!r.ok) return fail("Inicia sesión con Steam antes de entrar.");
        token = z.object({ token: z.string() }).parse(await r.json()).token;
      }
      const response = await fetch(address + "/join", {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instance: info.instance, protocolVersion: PROTOCOL_VERSION, password, token }),
        signal,
      });
      if (!response.ok)
        return fail(
          response.status === 409
            ? "Servidor lleno."
            : "Acceso denegado. Revisa la contraseña y los permisos de tu cuenta.",
        );
      const seat = seatSchema.parse(await response.json());
      if (signal.aborted) return;
      const client = await new Client(address).consumeSeatReservation(seat);
      if (signal.aborted) return void client.leave();
      connection = client;
      room.current = client;
      client.reconnection.enabled = false;
      client.onLeave(() => fail("Se cerró la conexión con el servidor."));
      client.onError(() => fail("Error de conexión."));
      client.onMessage("broadcast", (raw: unknown) => {
        const event = broadcastSchema.safeParse(raw);
        if (
          !event.success ||
          !info.lock.some((p) => p.id === event.data.plugin && p.permissions.includes("net.broadcast"))
        )
          return;
        announce(event.data.plugin + " · " + event.data.message);
        window.clearTimeout(hide);
        hide = window.setTimeout(() => announce(""), 5000);
      });
      client.onMessage("notice", (raw: unknown) => {
        if (typeof raw === "string") setNotice(raw.slice(0, 2000));
      });
      let replica: Replica,
        seq = 0,
        elapsed = 0,
        lastPaint = -Infinity;
      client.onMessage("state", (raw: unknown) => {
        if (signal.aborted || !renderer) return;
        try {
          const frame = stateSchema.parse(raw);
          if (!runtime) {
            keyboard = new KeyboardInput(window);
            runtime = createRuntime({
              renderer,
              shadows: settings.shadows,
              atmosphere: settings.atmosphere,
              havok,
              world: {
                format: "universe.world",
                formatVersion: 1,
                id: info.world,
                name: info.name,
                engine: info.universeVersion,
                settings: frame.settings,
                entities: [],
              },
              canvas: target,
              assets: { allowModels: false },
            });
            runtime.camera.setControls({
              sensitivity: settings.cameraSensitivity,
              invertY: settings.invertY,
            });
            replica = new Replica(runtime);
            runtime.scheduler.add({
              name: "network",
              phase: "frame",
              order: 350,
              update(_w, dt) {
                elapsed += dt;
                if (elapsed >= 1 / 30 && runtime && keyboard) {
                  const input = { ...keyboard.read(), yaw: runtime.camera.yaw };
                  client.send("input", { ...input, seq: ++seq });
                  replica.pending.push({ input, seq, dt: Math.min(elapsed, 0.1) });
                  if (replica.pending.length > 12) replica.pending.shift();
                  elapsed %= 1 / 30;
                }
                replica.update(dt);
              },
            });
            window.addEventListener("resize", resize);
            runtime.start();
          }
          replica.apply(frame);
          tick.current = frame.tick;
          if (performance.now() - lastPaint >= 100) {
            lastPaint = performance.now();
            show(frame);
            if (frame.match.status !== "ended") dismiss(false);
          }
        } catch {
          fail("Se recibieron datos de partida no válidos.");
        }
      });
    }
    const timeout = setTimeout(() => {
      if (!runtime) fail("El servidor no responde.");
    }, 20000);
    void connect().catch(() => fail("No se pudo iniciar la partida. Comprueba el servidor y tu conexión."));
    return () => {
      clearTimeout(timeout);
      if (!signal.aborted) stop();
    };
  }, [address, info, password, settings]);
  const action = (plugin: string, action: string) => room.current?.send("action", { plugin, action });
  return (
    <div className="game mode-play network">
      <canvas ref={canvas} className="viewport" tabIndex={0} aria-label="Mundo multijugador" />
      <div className="hud">
        <div className="toolbar">
          <strong>{info.name}</strong>
          {state && !error && (
            <span>
              {state.player} · {state.online}/{info.players.max} jugadores
            </span>
          )}
          <button type="button" className="hud-exit" onClick={exit}>
            Desconectar
          </button>
        </div>
        {error ? (
          <p role="alert" className="hud-center error">
            {error}
          </p>
        ) : !state ? (
          <p className="hud-center">Conectando…</p>
        ) : (
          <>
            {announcement && (
              <p role="status" className="notice">
                {announcement}
              </p>
            )}
            <PluginHud items={state.ui} clock={clock} onAction={action} />
            {!dismissed && (
              <MatchOverlay
                items={state.ui}
                clock={clock}
                match={state.match}
                player={state.player}
                onAction={action}
                onExit={exit}
                onDismiss={() => dismiss(true)}
              />
            )}
            {state.match.status === "failed" && (
              <p role="alert">Falló el modo de juego. {state.match.reason}</p>
            )}
            <div className="hud-bottom">
              <span>WASD · Espacio · Shift · Arrastrar para girar · Esc para salir</span>
              {state.admin && (
                <form
                  className="toolbar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    room.current?.send("admin", command);
                    setCommand("");
                  }}
                >
                  <input
                    aria-label="Comando de administración"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                  />
                  <button>Ejecutar</button>
                  <output>{notice}</output>
                </form>
              )}
              {settings.showStats && <span>Tick {state.tick}</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
