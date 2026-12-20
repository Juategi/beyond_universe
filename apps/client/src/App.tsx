import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { SettingsScreen } from "./menu/SettingsScreen";
import { WorldsScreen } from "./menu/WorldsScreen";
import { loadSettings, type Settings } from "./settings";

// El motor (Babylon + Havok) se descarga solo al entrar en un mundo.
const GameScreen = lazy(() => import("./game/GameScreen"));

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
  | { kind: "settings" }
  | { kind: "game"; worldId: string };

/** Ruta de migas que se muestra bajo el título. */
const TRAIL: Record<Exclude<Screen["kind"], "game">, string[]> = {
  menu: [],
  play: ["PLAY"],
  worlds: ["PLAY", "MUNDOS LOCALES"],
  settings: ["SETTINGS"],
};

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: "menu" });
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const go = useCallback((next: Screen) => setScreen(next), []);

  // Escape vuelve atrás en los menús (dentro de un mundo lo gestiona la pantalla de juego).
  useEffect(() => {
    if (screen.kind === "menu" || screen.kind === "game") return;
    const back: Screen = screen.kind === "worlds" ? { kind: "play" } : { kind: "menu" };
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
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
          <MainMenu onPlay={() => go({ kind: "play" })} onSettings={() => go({ kind: "settings" })} />
        )}
        {screen.kind === "play" && (
          <PlayMenu onLocal={() => go({ kind: "worlds" })} onBack={() => go({ kind: "menu" })} />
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
        Fase 5 · Shell de interfaz · lo marcado como «pendiente» aún no existe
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

export function MainMenu({ onPlay, onSettings }: { onPlay: () => void; onSettings: () => void }) {
  return (
    <MenuList
      label="Menú principal"
      items={[
        { id: "play", label: "PLAY", note: "mundos locales y servidores", onSelect: onPlay },
        { id: "community", label: "COMMUNITY", note: "propuestas y votaciones", pendingPhase: 6 },
        { id: "contribute", label: "CONTRIBUTE", note: "contribuir con agentes", pendingPhase: 8 },
        { id: "settings", label: "SETTINGS", note: "gráficos, cámara y controles", onSelect: onSettings },
      ]}
    />
  );
}

export function PlayMenu({ onLocal, onBack }: { onLocal: () => void; onBack: () => void }) {
  return (
    <MenuList
      label="Jugar"
      items={[
        { id: "local", label: "MUNDOS LOCALES", note: "crear, editar y jugar", onSelect: onLocal },
        { id: "connect", label: "CONECTAR A SERVIDOR", note: "por dirección", pendingPhase: 9 },
        { id: "browse", label: "EXPLORAR SERVIDORES", note: "servidores públicos", pendingPhase: 9 },
        { id: "back", label: "VOLVER", note: "menú principal · Esc", onSelect: onBack },
      ]}
    />
  );
}
