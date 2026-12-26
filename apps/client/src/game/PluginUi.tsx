import type { MatchState, PluginUi } from "@universe/plugin-runtime";
import type { UiNode } from "@universe/plugin-sdk";
import { useEffect, useState } from "react";

/** Reloj de simulación: tick actual y duración del tick. */
export interface SimClock {
  tick: () => number;
  fixedDt: number;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const minutes = Math.floor(s / 60);
  return `${minutes}:${(s - minutes * 60).toFixed(2).padStart(5, "0")}`;
}

/** Dibuja un árbol de UI declarativa. Solo texto y controles propios: nunca HTML del plugin. */
export function UiView({
  node,
  clock,
  onAction,
}: {
  node: UiNode;
  clock: SimClock;
  onAction: (action: string) => void;
}) {
  switch (node.type) {
    case "text":
      return <span className={`ui-text ui-${node.variant ?? "normal"}`}>{node.text}</span>;
    case "timer":
      return <Timer since={node.since} until={node.until} label={node.label} clock={clock} />;
    case "progress": {
      const pct = Math.max(0, Math.min(100, (node.value / node.max) * 100));
      return (
        <span className="ui-progress" title={node.label}>
          {node.label && <span className="ui-muted">{node.label}</span>}
          <span className="ui-bar">
            <span style={{ width: `${pct}%` }} />
          </span>
        </span>
      );
    }
    case "button":
      return (
        <button type="button" onClick={() => onAction(node.action)}>
          {node.label}
        </button>
      );
    case "list":
      return (
        <dl className="ui-list">
          {node.items.map((item, i) => (
            <div key={i}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      );
    case "stack":
      return (
        <div className={`ui-stack ui-${node.direction ?? "column"}`}>
          {node.children.map((child, i) => (
            <UiView key={i} node={child} clock={clock} onAction={onAction} />
          ))}
        </div>
      );
  }
}

function Timer({
  since,
  until,
  label,
  clock,
}: {
  since: number;
  until: number | undefined;
  label: string | undefined;
  clock: SimClock;
}) {
  const [now, setNow] = useState(() => clock.tick());
  useEffect(() => {
    if (until !== undefined) return;
    const timer = window.setInterval(() => setNow(clock.tick()), 50);
    return () => window.clearInterval(timer);
  }, [clock, until]);
  const end = until ?? now;
  return (
    <span className="ui-timer">
      {label && <span className="ui-muted">{label} </span>}
      {formatTime((end - since) * clock.fixedDt)}
    </span>
  );
}

/** HUD de todos los plugins, arriba en el centro. */
export function PluginHud({
  items,
  clock,
  onAction,
}: {
  items: PluginUi[];
  clock: SimClock;
  onAction: (pluginId: string, action: string) => void;
}) {
  const huds = items.filter((i) => i.hud);
  if (!huds.length) return null;
  return (
    <div className="plugin-hud" aria-live="polite">
      {huds.map((i) => (
        <div key={i.pluginId} className="plugin-hud-item">
          <UiView node={i.hud!} clock={clock} onAction={(a) => onAction(i.pluginId, a)} />
        </div>
      ))}
    </div>
  );
}

/** Pantallas de plugins y, al terminar la partida, el resultado con las opciones de seguir. */
export function MatchOverlay({
  items,
  match,
  clock,
  onAction,
  onRestart,
  player = "local",
  onDismiss,
  onExit,
}: {
  items: PluginUi[];
  match: MatchState;
  clock: SimClock;
  onAction: (pluginId: string, action: string) => void;
  player?: string;
  onRestart?: () => void;
  onDismiss: () => void;
  onExit: () => void;
}) {
  const screens = items.filter((i) => i.screen);
  const ended = match.status === "ended" && match.result;
  if (!screens.length && !ended) return null;
  const result = match.result;
  const won = result?.winners.includes(player);
  return (
    <div className="match-overlay" role="dialog" aria-label={ended ? "Fin de la partida" : "Plugin"}>
      <div className="match-card">
        {ended && result && (
          <>
            <h2 className={won ? "win" : "lose"}>{won ? "¡VICTORIA!" : "FIN DE LA PARTIDA"}</h2>
            <p className="ui-muted">{result.reason}</p>
            {result.time !== undefined && <p className="match-time">{formatTime(result.time)}</p>}
            {result.details && result.details.length > 0 && (
              <UiView node={{ type: "list", items: result.details }} clock={clock} onAction={() => {}} />
            )}
          </>
        )}
        {screens.map((i) => (
          <div key={i.pluginId} className="plugin-screen">
            <UiView node={i.screen!} clock={clock} onAction={(a) => onAction(i.pluginId, a)} />
          </div>
        ))}
        {ended && (
          <div className="match-actions">
            {onRestart && (
              <button type="button" onClick={onRestart}>
                Repetir
              </button>
            )}
            <button type="button" onClick={onDismiss}>
              Seguir explorando
            </button>
            <button type="button" onClick={onExit}>
              Menú
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
