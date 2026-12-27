import {
  fieldSchemaToZod,
  type PluginHost,
  type PluginInfo,
  type ResolveIssue,
} from "@universe/plugin-runtime";
import { CAPABILITIES } from "@universe/plugin-sdk";
import { useEffect, useState } from "react";
import { Field } from "./PluginFields";
import { PLUGIN_CATALOG } from "./plugins";

interface Props {
  host: PluginHost;
  lock: Readonly<Record<string, string>>;
  gameMode: string;
  rules: Readonly<Record<string, unknown>>;
  issues: ResolveIssue[];
  onToggle: (id: string, enable: boolean) => void;
  onSetMode: (id: string) => void;
  onSetRules: (rules: Record<string, unknown>) => void;
  onClose: () => void;
}

const STATUS: Record<PluginInfo["status"], string> = {
  loading: "loading",
  active: "active",
  warning: "warning",
  disabled: "disabled",
  crashed: "stopped",
  failed: "failed to load",
};

/** World plugins: status, permissions, usage and log. Enabling or removing one reloads the world. */
export function PluginsDialog({
  host,
  lock,
  gameMode,
  rules,
  issues,
  onToggle,
  onSetMode,
  onSetRules,
  onClose,
}: Props) {
  const [infos, setInfos] = useState(() => host.plugins());
  useEffect(() => {
    const timer = window.setInterval(() => setInfos(host.plugins()), 500);
    return () => window.clearInterval(timer);
  }, [host]);

  const missing = Object.keys(lock).filter((id) => !PLUGIN_CATALOG.some((c) => c.manifest.id === id));
  const modes = PLUGIN_CATALOG.filter((c) => c.manifest.kind === "gamemode");
  const plugins = PLUGIN_CATALOG.filter((c) => c.manifest.kind !== "gamemode");
  const rulesSchema = host.describeRules();
  const [draft, setDraft] = useState<Record<string, unknown>>(() => ({ ...rules }));
  const [rulesError, setRulesError] = useState<string | null>(null);
  const applyRules = () => {
    if (!rulesSchema) return;
    const parsed = fieldSchemaToZod(rulesSchema).safeParse(draft);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setRulesError(`${issue?.path.join(".") ?? ""}: ${issue?.message ?? ""}`);
      return;
    }
    onSetRules(parsed.data as Record<string, unknown>);
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog wide" role="dialog" aria-label="Plugins" onClick={(e) => e.stopPropagation()}>
        <h2>World plugins</h2>
        <p className="help">
          Each plugin runs isolated in its own worker, with no access to the network, the DOM or the engine.
          It can only do what its capabilities allow, and the engine validates every change it proposes.
        </p>
        <h3>Game mode</h3>
        <div className="mode-options" role="radiogroup" aria-label="Game mode">
          <label>
            <input
              type="radio"
              name="mode"
              checked={gameMode === "free"}
              onChange={() => onSetMode("free")}
            />
            <span>
              <strong>Free</strong> <span className="muted">no goals or rules</span>
            </span>
          </label>
          {modes.map(({ manifest, description }) => {
            const info = infos.find((i) => i.id === manifest.id);
            return (
              <label key={manifest.id}>
                <input
                  type="radio"
                  name="mode"
                  checked={gameMode === manifest.id}
                  onChange={() => onSetMode(manifest.id)}
                />
                <span>
                  <strong>{manifest.id}</strong> {manifest.version}{" "}
                  <span className="muted">
                    {description}
                    {gameMode === manifest.id && info ? ` · ${STATUS[info.status]}` : ""}
                  </span>
                  {gameMode === manifest.id && info?.reason && <span className="error"> {info.reason}</span>}
                </span>
              </label>
            );
          })}
        </div>
        {gameMode !== "free" && rulesSchema?.type === "object" && (
          <div className="rules-form">
            <h3>Rules</h3>
            {Object.entries(rulesSchema.properties).map(([key, field]) => (
              <Field
                key={key}
                name={key}
                field={field}
                value={draft[key] ?? field.default}
                onCommit={(v) => {
                  setRulesError(null);
                  setDraft((d) => ({ ...d, [key]: v }));
                }}
              />
            ))}
            {rulesError && <p className="error">{rulesError}</p>}
            <button type="button" onClick={applyRules}>
              Apply rules (restarts the match)
            </button>
          </div>
        )}

        <h3>Plugins</h3>
        <ul className="plugins">
          {plugins.map(({ manifest, description }) => {
            const info = infos.find((i) => i.id === manifest.id);
            const enabled = manifest.id in lock;
            const issue = issues.find((i) => i.id === manifest.id);
            return (
              <li key={manifest.id}>
                <div className="plugin-head">
                  <span>
                    <strong>{manifest.id}</strong> {manifest.version} · {manifest.kind}
                  </span>
                  <span className={`badge status-${info?.status ?? "off"}`}>
                    {info ? STATUS[info.status] : enabled ? "not loaded" : "not in use"}
                  </span>
                  <button type="button" onClick={() => onToggle(manifest.id, !enabled)}>
                    {enabled ? "Remove from world" : "Use in this world"}
                  </button>
                </div>
                <p className="muted">{description}</p>
                {issue && <p className="muted">{issue.message}</p>}
                {info?.reason && <p className="error">{info.reason}</p>}
                <ul className="caps">
                  {manifest.permissions.map((cap) => {
                    const denied = info?.permissions.denied.find((d) => d.capability === cap);
                    return (
                      <li key={cap} className={denied ? "denied" : ""} title={denied?.reason}>
                        <code>{cap}</code> {CAPABILITIES[cap]}
                        {denied ? " (denied)" : ""}
                      </li>
                    );
                  })}
                  {manifest.permissions.length === 0 && <li className="muted">No capabilities.</li>}
                </ul>
                {info && info.stats.ticks > 0 && (
                  <p className="muted">
                    {info.stats.ticks} ticks · {info.stats.avgCpuMs.toFixed(2)} ms/tick on average (budget{" "}
                    {manifest.limits.tickBudgetMs} ms) · {info.stats.rejected} rejected commands
                  </p>
                )}
                {info && info.logs.length > 0 && (
                  <pre className="plugin-log">
                    {info.logs
                      .slice(-6)
                      .map((l) => `[${l.level}] t${l.tick} ${l.message}${l.count > 1 ? ` ×${l.count}` : ""}`)
                      .join("\n")}
                  </pre>
                )}
              </li>
            );
          })}
          {missing.map((id) => (
            <li key={id}>
              <div className="plugin-head">
                <span>
                  <strong>{id}</strong> {lock[id]}
                </span>
                <span className="badge status-failed">unavailable</span>
                <button type="button" onClick={() => onToggle(id, false)}>
                  Remove from world
                </button>
              </div>
              <p className="muted">This client does not have the plugin. Its data is kept unused.</p>
            </li>
          ))}
        </ul>
        <p className="help">
          Enabling or removing a plugin reloads the world with the current changes (unsaved). Removing a
          plugin does not delete its data: it is kept and works again if you re-enable the plugin. Pending:
          plugins from the community (Phase 7) and from servers (Phase 9).
        </p>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
