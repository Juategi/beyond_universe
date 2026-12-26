import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { SettingsScreen } from "./menu/SettingsScreen";
import { WorldsScreen } from "./menu/WorldsScreen";
import { loadSettings, type Settings } from "./settings";
import { desktop } from "./desktop";

// El motor (Babylon + Havok) se descarga solo al entrar en un mundo.
const HostScreen = lazy(() => import("./menu/HostScreen"));
const ServersScreen = lazy(() => import("./menu/ServersScreen"));
const GameScreen = lazy(() => import("./game/GameScreen"));
const CommunityScreen = lazy(() => import("./menu/CommunityScreen"));

export interface MenuItem {
  id: string;
  label: string;
  note: string;
  /** Fase del plan en la que se implementa, si aún está pendiente. */
  pendingPhase?: number;
  onSelect?: () => void;
}

type Screen =
  | { kind: "menu" }
  | { kind: "play" }
  | { kind: "worlds" }
  | { kind: "host" }
  | { kind: "connect" | "browse" }
  | { kind: "settings" }
  | { kind: "community" | "contribute" }
  | { kind: "game"; worldId: string };

/** Ruta de migas que se muestra bajo el título. */
const TRAIL: Record<Exclude<Screen["kind"], "game">, string[]> = {
  menu: [],
  play: ["PLAY"],
  host: ["PLAY", "HOSTEAR PARTIDA"],
  connect: ["PLAY", "CONECTAR A SERVIDOR"],
  browse: ["PLAY", "EXPLORAR SERVIDORES"],
  worlds: ["PLAY", "MUNDOS LOCALES"],
  settings: ["SETTINGS"],
  community: ["COMMUNITY"],
  contribute: ["CONTRIBUTE"],
};

export function App() {
  const [screen, setScreen] = useState<Screen>(() => ({
    kind:
      typeof window !== "undefined" && new URLSearchParams(location.search).has("community")
        ? "community"
        : "menu",
  }));
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const go = useCallback((next: Screen) => setScreen(next), []);

  // Escape vuelve atrás en los menús (dentro de un mundo lo gestiona la pantalla de juego).
  useEffect(() => {
    if (screen.kind === "menu" || screen.kind === "game" || screen.kind === "host") return;
    const back: Screen = ["connect", "browse", "worlds"].includes(screen.kind)
      ? { kind: "play" }
      : { kind: "menu" };
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement;
      if (e.code === "Escape" && !typing) setScreen(back);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen.kind]);

  if (screen.kind === "game") {
    return (
      <Suspense fallback={<div className="loading">Cargando el motor…</div>}>
        <GameScreen
          key={screen.worldId}
          worldId={screen.worldId}
          settings={settings}
          onExit={() => go({ kind: "worlds" })}
        />
      </Suspense>
    );
  }

  return (
    <div className="menu-screen">
      <header>
        <h1>UNIVERSE</h1>
        <p className="tagline">Un universo que todavía se está construyendo.</p>
        {TRAIL[screen.kind].length > 0 && (
          <p className="trail" aria-label="Estás en">
            {["UNIVERSE", ...TRAIL[screen.kind]].join(" / ")}
          </p>
        )}
      </header>
      <main className="menu-body">
        {screen.kind === "menu" && (
          <MainMenu
            onPlay={() => go({ kind: "play" })}
            onSettings={() => go({ kind: "settings" })}
            onCommunity={() => go({ kind: "community" })}
            onContribute={() => go({ kind: "contribute" })}
          />
        )}
        {(screen.kind === "community" || screen.kind === "contribute") && (
          <Suspense fallback={<p>Cargando la comunidad…</p>}>
            <CommunityScreen
              contribute={screen.kind === "contribute"}
              onToggle={() => go({ kind: screen.kind === "community" ? "contribute" : "community" })}
              onBack={() => go({ kind: "menu" })}
            />
          </Suspense>
        )}
        {screen.kind === "play" && (
          <PlayMenu
            onHost={() => go({ kind: "host" })}
            onServers={(kind) => go({ kind })}
            onLocal={() => go({ kind: "worlds" })}
            onBack={() => go({ kind: "menu" })}
          />
        )}
        {screen.kind === "host" && desktop && (
          <Suspense fallback={<p>Cargando mundos…</p>}>
            <HostScreen bridge={desktop} settings={settings} back={() => go({ kind: "play" })} />
          </Suspense>
        )}
        {(screen.kind === "connect" || screen.kind === "browse") && (
          <Suspense fallback={<p>Cargando servidores…</p>}>
            <ServersScreen
              browse={screen.kind === "browse"}
              settings={settings}
              back={() => go({ kind: "play" })}
            />
          </Suspense>
        )}
        {screen.kind === "worlds" && (
          <WorldsScreen
            onPlay={(worldId) => go({ kind: "game", worldId })}
            onBack={() => go({ kind: "play" })}
          />
        )}
        {screen.kind === "settings" && (
          <SettingsScreen settings={settings} onChange={setSettings} onBack={() => go({ kind: "menu" })} />
        )}
      </main>
      <footer className="status">
        {desktop
          ? "Escritorio · Integración nativa de Steam pendiente"
          : "Multijugador en servidores de la comunidad"}
      </footer>
    </div>
  );
}

/** Lista de opciones de menú. Las pendientes se ven desactivadas y dicen en qué fase llegan. */
export function MenuList({ label, items }: { label: string; items: MenuItem[] }) {
  return (
    <nav className="menu" aria-label={label}>
      {items.map((item) => {
        const pending = item.pendingPhase !== undefined;
        return (
          <button
            key={item.id}
            type="button"
            className={item.id === "back" ? "back" : undefined}
            disabled={pending}
            title={pending ? `Pendiente: se implementa en la Fase ${item.pendingPhase}` : undefined}
            onClick={item.onSelect}
          >
            {item.label}
            <span className="note">{pending ? `pendiente · fase ${item.pendingPhase}` : item.note}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function MainMenu({
  onPlay,
  onSettings,
  onCommunity,
  onContribute,
}: {
  onPlay: () => void;
  onSettings: () => void;
  onCommunity: () => void;
  onContribute: () => void;
}) {
  return (
    <MenuList
      label="Menú principal"
      items={[
        { id: "play", label: "PLAY", note: "mundos locales y servidores", onSelect: onPlay },
        { id: "community", label: "COMMUNITY", note: "propuestas y votaciones", onSelect: onCommunity },
        { id: "contribute", label: "CONTRIBUTE", note: "contribuir con agentes", onSelect: onContribute },
        { id: "settings", label: "SETTINGS", note: "gráficos, cámara y controles", onSelect: onSettings },
      ]}
    />
  );
}

export function PlayMenu({
  onLocal,
  onHost,
  onServers,
  onBack,
}: {
  onServers: (kind: "connect" | "browse") => void;
  onLocal: () => void;
  onHost?: () => void;
  onBack: () => void;
}) {
  return (
    <MenuList
      label="Jugar"
      items={[
        { id: "local", label: "MUNDOS LOCALES", note: "crear, editar y jugar", onSelect: onLocal },
        ...(desktop && onHost
          ? [
              {
                id: "host",
                label: "HOSTEAR PARTIDA",
                note: "en este equipo o por red local",
                onSelect: onHost,
              },
            ]
          : []),
        {
          id: "connect",
          label: "CONECTAR A SERVIDOR",
          note: "por dirección",
          onSelect: () => onServers("connect"),
        },
        {
          id: "browse",
          label: "EXPLORAR SERVIDORES",
          note: "servidores públicos",
          onSelect: () => onServers("browse"),
        },
        { id: "back", label: "VOLVER", note: "menú principal · Esc", onSelect: onBack },
      ]}
    />
  );
}
