import { lazy, Suspense, useCallback, useState } from "react";
import { WORLDS, type WorldEntry } from "./worlds";

// El motor (Babylon + Havok) se descarga solo al entrar en un mundo.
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
  {
    id: "play",
    label: "PLAY",
    phase: 5,
    enabled: true,
    note: "modo libre o carrera · selector de mundos en fase 5",
  },
  { id: "community", label: "COMMUNITY", phase: 6, enabled: false, note: "pendiente · fase 6" },
  { id: "contribute", label: "CONTRIBUTE", phase: 8, enabled: false, note: "pendiente · fase 8" },
  { id: "settings", label: "SETTINGS", phase: 5, enabled: false, note: "pendiente · fase 5" },
];

type Screen = { kind: "menu" } | { kind: "play-menu" } | { kind: "game"; world: WorldEntry };

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: "menu" });
  const toMenu = useCallback(() => setScreen({ kind: "menu" }), []);

  if (screen.kind === "game") {
    return (
      <Suspense fallback={<div className="loading">Cargando el motor…</div>}>
        <GameScreen key={screen.world.id} world={screen.world} onExit={toMenu} />
      </Suspense>
    );
  }

  return (
    <div className="menu-screen">
      <header>
        <h1>UNIVERSE</h1>
        <p className="tagline">Un universo que todavía se está construyendo.</p>
      </header>
      {screen.kind === "play-menu" ? (
        <PlayMenu onPick={(world) => setScreen({ kind: "game", world })} onBack={toMenu} />
      ) : (
        <nav className="menu" aria-label="Menú principal">
          {MENU.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!item.enabled}
              title={item.enabled ? undefined : `Pendiente: se implementa en la Fase ${item.phase}`}
              onClick={item.id === "play" ? () => setScreen({ kind: "play-menu" }) : undefined}
            >
              {item.label}
              <span className="note">{item.note}</span>
            </button>
          ))}
        </nav>
      )}
      <footer className="status">Fase 4 · Game Modes</footer>
    </div>
  );
}

/** PLAY: elegir modo libre o carrera. Mundos locales, servidores y exploración llegan en las fases 5 y 9. */
export function PlayMenu({ onPick, onBack }: { onPick: (world: WorldEntry) => void; onBack: () => void }) {
  return (
    <nav className="menu" aria-label="Jugar">
      {WORLDS.map((world) => (
        <button key={world.id} type="button" onClick={() => onPick(world)} title={world.description}>
          {world.label}
          <span className="note">{world.mode}</span>
        </button>
      ))}
      <button type="button" disabled title="Pendiente: se implementa en la Fase 9">
        SERVIDOR
        <span className="note">pendiente · fase 9</span>
      </button>
      <button type="button" className="back" onClick={onBack}>
        VOLVER
        <span className="note">menú principal</span>
      </button>
    </nav>
  );
}
