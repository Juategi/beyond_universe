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
        if (active) warn("Could not read the library.");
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
    if (!request.success) return warn("Check the game's name and settings.");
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
          ? "Could not verify the room. Check the network and try again."
          : (String(error).split("Error: ").pop() ?? "Could not open the room."),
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
      warn("The room closed without confirming the save. Check the latest backup.");
    } finally {
      setRoom(null);
      wait(false);
    }
  }
  if (playing && room)
    return createPortal(
      <Suspense fallback={<p>Loading the engine…</p>}>
        <NetworkGame {...room} settings={settings} exit={() => play(false)} />
      </Suspense>,
      document.body,
    );
  return (
    <section className="worlds community servers" aria-label="Host game">
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {room ? (
        <article>
          <h2>{room.info.name} · Private room</h2>
          <p>
            {room.info.world} · {room.info.gameMode} · Up to {room.info.players.max} players ·{" "}
            {badge(room.info)}
          </p>
          <p>
            {room.address.startsWith("http://127.")
              ? "Only this computer can join."
              : "Share the address or the code on your local network."}{" "}
            {room.password && "Send the password separately."}
          </p>
          <label className="setting">
            Room address
            <input readOnly value={room.address} onFocus={(e) => e.target.select()} />
          </label>
          <label className="setting">
            Invite code
            <input readOnly value={"U-" + btoa(room.address)} onFocus={(e) => e.target.select()} />
          </label>
          <h3>Plugin permissions</h3>
          {room.info.lock.map((p) => (
            <p key={p.id}>
              {p.id} · {p.version} · {p.permissions.join(" · ") || "No permissions"}
            </p>
          ))}
          <p>
            When you disconnect, you come back here. Closing the room saves the world and disconnects
            everyone.
          </p>
          <div className="actions">
            <button disabled={busy} className="primary" onClick={() => play(true)}>
              Join my game
            </button>
            <button disabled={busy} onClick={() => void stop()}>
              {busy ? "Saving…" : "Close room"}
            </button>
          </div>
        </article>
      ) : (
        <>
          <div className="actions">
            <button disabled={busy} onClick={back}>
              BACK
            </button>
            <h2>Private game</h2>
          </div>
          <p>
            The room uses a copy of your world. If you open the same world again without changing it, you
            resume the multiplayer copy.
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
                    World
                    <select name="world" required>
                      {worlds.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} · {w.gameMode === "free" ? "Free mode" : w.gameMode}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="setting wide">
                    Room name
                    <input name="name" required maxLength={64} defaultValue="My game" />
                  </label>
                </div>
                <div className="actions">
                  <label className="setting">
                    Network
                    <select name="bind">
                      {interfaces.map((ip) => (
                        <option key={ip} value={ip}>
                          {ip === "127.0.0.1" ? "This computer only" : "Local network · " + ip}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="setting">
                    Port (0 for automatic)
                    <input name="port" type="number" min={0} max={65535} defaultValue={0} required />
                  </label>
                  <label className="setting">
                    Players
                    <input name="players" type="number" min={2} max={1000} defaultValue={8} required />
                  </label>
                  <label className="setting">
                    Access password (optional)
                    <input
                      type="password"
                      autoComplete="off"
                      name="password"
                      minLength={4}
                      maxLength={128}
                      placeholder="At least 4 characters"
                    />
                  </label>
                </div>
                <p>Guest access. The connection is not encrypted. Only use trusted networks.</p>
                <button className="primary" disabled={!worlds.length}>
                  {busy ? "Opening…" : "Open room"}
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}
    </section>
  );
}
