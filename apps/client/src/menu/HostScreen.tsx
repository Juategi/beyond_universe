import { lazy, Suspense, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { hostRequest, serverInfoSchema, type ServerInfo } from "@universe/protocol";
import type { DesktopBridge } from "../desktop";
import type { Settings } from "../settings";
import type { LibraryEntry } from "../library/library";
import { getLocalStore } from "../game/store";
import { badge, compatible } from "./servers";

const NetworkGame = lazy(() => import("../game/NetworkGame"));
interface Props {
  bridge: DesktopBridge;
  settings: Settings;
  back: () => void;
}
type Room = { address: string; info: ServerInfo; password: string };

export default function HostScreen({ bridge, settings, back }: Props) {
  const [worlds, list] = useState<LibraryEntry[]>([]);
  const [interfaces, addresses] = useState<string[]>([]);
  const [room, setRoom] = useState<Room | null>(null);
  const [playing, play] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([getLocalStore().library.list(), bridge.addresses()])
      .then(([catalog, ips]) => {
        if (!active) return;
        list(catalog.worlds.filter((w) => !w.error));
        addresses(ips);
      })
      .catch(() => {
        if (active) warn("No se pudo leer la biblioteca.");
      });
    return () => {
      active = false;
    };
  }, [bridge]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (
        e.code !== "Escape" ||
        busy ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (playing) play(false);
      else if (!room) back();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [busy, playing, room, back]);

  async function start(form: FormData) {
    const request = hostRequest.safeParse({
      world: form.get("world"),
      name: form.get("name"),
      bind: form.get("bind"),
      maxPlayers: Number(form.get("players")),
      port: Number(form.get("port")),
      password: form.get("password") || null,
    });
    if (!request.success) return warn("Revisa el nombre y la configuración de la partida.");
    wait(true);
    warn("");
    let opened = false;
    try {
      const address = await bridge.start(request.data);
      opened = true;
      const response = await fetch(address + "/info", {
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      const info = serverInfoSchema.parse(await response.json());
      if (!compatible(info) || info.world !== request.data.world) throw new Error();
      setRoom({ address, info, password: request.data.password ?? "" });
    } catch (error) {
      if (opened) await bridge.stop().catch(() => {});
      warn(
        opened
          ? "No se pudo verificar la sala. Comprueba la red y vuelve a intentarlo."
          : (String(error).split("Error: ").pop() ?? "No se pudo abrir la sala."),
      );
    } finally {
      wait(false);
    }
  }
  async function stop() {
    wait(true);
    warn("");
    try {
      await bridge.stop();
    } catch {
      warn("La sala se cerró sin confirmar el guardado. Comprueba la última copia de seguridad.");
    } finally {
      setRoom(null);
      wait(false);
    }
  }
  if (playing && room)
    return createPortal(
      <Suspense fallback={<p>Cargando el motor…</p>}>
        <NetworkGame {...room} settings={settings} exit={() => play(false)} />
      </Suspense>,
      document.body,
    );
  return (
    <section className="worlds community servers" aria-label="Hostear partida">
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {room ? (
        <article>
          <h2>{room.info.name} · Sala privada</h2>
          <p>
            {room.info.world} · {room.info.gameMode} · Hasta {room.info.players.max} jugadores ·{" "}
            {badge(room.info)}
          </p>
          <p>
            {room.address.startsWith("http://127.")
              ? "Solo se puede entrar desde este equipo."
              : "Comparte la dirección o el código en tu red local."}{" "}
            {room.password && "Envía la contraseña por separado."}
          </p>
          <label className="setting">
            Dirección de la sala
            <input readOnly value={room.address} onFocus={(e) => e.target.select()} />
          </label>
          <label className="setting">
            Código de invitación
            <input readOnly value={"U-" + btoa(room.address)} onFocus={(e) => e.target.select()} />
          </label>
          <h3>Permisos de los plugins</h3>
          {room.info.lock.map((p) => (
            <p key={p.id}>
              {p.id} · {p.version} · {p.permissions.join(" · ") || "Sin permisos"}
            </p>
          ))}
          <p>Al desconectarte vuelves aquí. Cerrar la sala guarda el mundo y desconecta a todos.</p>
          <div className="actions">
            <button disabled={busy} className="primary" onClick={() => play(true)}>
              Entrar en mi partida
            </button>
            <button disabled={busy} onClick={() => void stop()}>
              {busy ? "Guardando…" : "Cerrar sala"}
            </button>
          </div>
        </article>
      ) : (
        <>
          <div className="actions">
            <button disabled={busy} onClick={back}>
              VOLVER
            </button>
            <h2>Partida privada</h2>
          </div>
          <p>
            La sala usa una copia de tu mundo. Si vuelves a abrir el mismo mundo sin modificarlo, retomas la
            copia multijugador.
          </p>
          {interfaces.length > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void start(new FormData(e.currentTarget));
              }}
            >
              <fieldset disabled={busy}>
                <div className="actions">
                  <label className="setting wide">
                    Mundo
                    <select name="world" required>
                      {worlds.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} · {w.gameMode === "free" ? "Modo libre" : w.gameMode}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="setting wide">
                    Nombre de la sala
                    <input name="name" required maxLength={64} defaultValue="Mi partida" />
                  </label>
                </div>
                <div className="actions">
                  <label className="setting">
                    Red
                    <select name="bind">
                      {interfaces.map((ip) => (
                        <option key={ip} value={ip}>
                          {ip === "127.0.0.1" ? "Solo este equipo" : "Red local · " + ip}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="setting">
                    Puerto (0 para automático)
                    <input name="port" type="number" min={0} max={65535} defaultValue={0} required />
                  </label>
                  <label className="setting">
                    Jugadores
                    <input name="players" type="number" min={2} max={1000} defaultValue={8} required />
                  </label>
                  <label className="setting">
                    Contraseña de acceso (opcional)
                    <input
                      type="password"
                      autoComplete="off"
                      name="password"
                      minLength={4}
                      maxLength={128}
                      placeholder="Mínimo 4 caracteres"
                    />
                  </label>
                </div>
                <p>Acceso como invitado. La conexión va sin cifrar. Usa solo redes de confianza.</p>
                <button className="primary" disabled={!worlds.length}>
                  {busy ? "Abriendo…" : "Abrir sala"}
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}
    </section>
  );
}
