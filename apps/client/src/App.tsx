import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { SettingsScreen } from "./menu/SettingsScreen";
import { WorldsScreen } from "./menu/WorldsScreen";
import { loadSettings, type Settings } from "./settings";
import { desktop } from "./desktop";

// The engine (Babylon + Havok) is only downloaded when entering a world.
const HostScreen = lazy(() => import("./menu/HostScreen"));
const ServersScreen = lazy(() => import("./menu/ServersScreen"));
const GameScreen = lazy(() => import("./game/GameScreen"));
const CommunityScreen = lazy(() => import("./menu/CommunityScreen"));

export interface MenuItem {
  id: string;
  label: string;
  note: string;
  /** Plan phase that implements it, if it is still pending. */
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

/** Breadcrumb trail shown under the title. */
const TRAIL: Record<Exclude<Screen["kind"], "game">, string[]> = {
  menu: [],
  play: ["PLAY"],
  host: ["PLAY", "HOST GAME"],
  connect: ["PLAY", "CONNECT TO SERVER"],
  browse: ["PLAY", "BROWSE SERVERS"],
  worlds: ["PLAY", "LOCAL WORLDS"],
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

  // Escape goes back in the menus (inside a world, the game screen handles it).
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
      <Suspense fallback={<div className="loading">Loading the engine…</div>}>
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
        <p className="tagline">A universe still under construction.</p>
        {TRAIL[screen.kind].length > 0 && (
          <p className="trail" aria-label="You are here">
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
          <Suspense fallback={<p>Loading the community…</p>}>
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
          <Suspense fallback={<p>Loading worlds…</p>}>
            <HostScreen bridge={desktop} settings={settings} back={() => go({ kind: "play" })} />
          </Suspense>
        )}
        {(screen.kind === "connect" || screen.kind === "browse") && (
          <Suspense fallback={<p>Loading servers…</p>}>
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
        {desktop ? "Desktop · Native Steam integration pending" : "Multiplayer on community servers"}
      </footer>
    </div>
  );
}

/** List of menu options. Pending ones look disabled and say in which phase they arrive. */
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
            title={pending ? `Pending: to be implemented in Phase ${item.pendingPhase}` : undefined}
            onClick={item.onSelect}
          >
            {item.label}
            <span className="note">{pending ? `pending · phase ${item.pendingPhase}` : item.note}</span>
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
      label="Main menu"
      items={[
        { id: "play", label: "PLAY", note: "local worlds and servers", onSelect: onPlay },
        { id: "community", label: "COMMUNITY", note: "proposals and votes", onSelect: onCommunity },
        { id: "contribute", label: "CONTRIBUTE", note: "contribute with agents", onSelect: onContribute },
        { id: "settings", label: "SETTINGS", note: "graphics, camera and controls", onSelect: onSettings },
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
      label="Play"
      items={[
        { id: "local", label: "LOCAL WORLDS", note: "create, edit and play", onSelect: onLocal },
        ...(desktop && onHost
          ? [
              {
                id: "host",
                label: "HOST GAME",
                note: "on this computer or the local network",
                onSelect: onHost,
              },
            ]
          : []),
        {
          id: "connect",
          label: "CONNECT TO SERVER",
          note: "by address",
          onSelect: () => onServers("connect"),
        },
        {
          id: "browse",
          label: "BROWSE SERVERS",
          note: "public servers",
          onSelect: () => onServers("browse"),
        },
        { id: "back", label: "BACK", note: "main menu · Esc", onSelect: onBack },
      ]}
    />
  );
}
