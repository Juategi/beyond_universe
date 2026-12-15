import { lazy, Suspense, useCallback, useState } from "react";

// El motor (Babylon + Havok) se descarga solo al entrar en PLAY.
const GameScreen = lazy(() => import("./game/GameScreen"));

interface MenuItem {
  id: "play" | "community" | "contribute" | "settings";
  label: string;
  /** Fase en la que se completa. */
  phase: number;
  enabled: boolean;
  note: string;
}

const MENU: MenuItem[] = [
  { id: "play", label: "PLAY", phase: 5, enabled: true, note: "genesis · selector de mundos en fase 5" },
  { id: "community", label: "COMMUNITY", phase: 6, enabled: false, note: "pendiente · fase 6" },
  { id: "contribute", label: "CONTRIBUTE", phase: 8, enabled: false, note: "pendiente · fase 8" },
  { id: "settings", label: "SETTINGS", phase: 5, enabled: false, note: "pendiente · fase 5" },
];

export function App() {
  const [screen, setScreen] = useState<"menu" | "play">("menu");
  const exit = useCallback(() => setScreen("menu"), []);

  if (screen === "play") {
    return (
      <Suspense fallback={<div className="loading">Cargando el motor…</div>}>
        <GameScreen onExit={exit} />
      </Suspense>
    );
  }

  return (
    <div className="menu-screen">
      <header>
        <h1>UNIVERSE</h1>
        <p className="tagline">Un universo que todavía se está construyendo.</p>
      </header>
      <nav className="menu" aria-label="Menú principal">
        {MENU.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={!item.enabled}
            title={item.enabled ? undefined : `Pendiente: se implementa en la Fase ${item.phase}`}
            onClick={item.id === "play" ? () => setScreen("play") : undefined}
          >
            {item.label}
            <span className="note">{item.note}</span>
          </button>
        ))}
      </nav>
      <footer className="status">Fase 1 · núcleo del motor</footer>
    </div>
  );
}
