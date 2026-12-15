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
  loading: "cargando",
  active: "activo",
  warning: "aviso",
  disabled: "desactivado",
  crashed: "detenido",
  failed: "no se pudo cargar",
};

/** Plugins del mundo: estado, permisos, consumo y registro. Activar o quitar uno recarga el mundo. */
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
        <h2>Plugins del mundo</h2>
        <p className="help">
          Cada plugin se ejecuta aislado en su propio worker, sin acceso a la red, al DOM ni al motor. Solo
          puede hacer lo que permiten sus capacidades, y el motor valida cada cambio que propone.
        </p>
        <h3>Modo de juego</h3>
        <div className="mode-options" role="radiogroup" aria-label="Modo de juego">
          <label>
            <input
              type="radio"
              name="mode"
              checked={gameMode === "free"}
              onChange={() => onSetMode("free")}
            />
            <span>
              <strong>Libre</strong> <span className="muted">sin objetivos ni reglas</span>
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
            <h3>Reglas</h3>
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
              Aplicar reglas (reinicia la partida)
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
                    {info ? STATUS[info.status] : enabled ? "no cargado" : "no se usa"}
                  </span>
                  <button type="button" onClick={() => onToggle(manifest.id, !enabled)}>
                    {enabled ? "Quitar del mundo" : "Usar en este mundo"}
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
                        {denied ? " (denegada)" : ""}
                      </li>
                    );
                  })}
                  {manifest.permissions.length === 0 && <li className="muted">Sin capacidades.</li>}
                </ul>
                {info && info.stats.ticks > 0 && (
                  <p className="muted">
                    {info.stats.ticks} ticks · {info.stats.avgCpuMs.toFixed(2)} ms/tick de media (presupuesto{" "}
                    {manifest.limits.tickBudgetMs} ms) · {info.stats.rejected} comandos rechazados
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
                <span className="badge status-failed">no disponible</span>
                <button type="button" onClick={() => onToggle(id, false)}>
                  Quitar del mundo
                </button>
              </div>
              <p className="muted">Este cliente no tiene el plugin. Sus datos se conservan sin usar.</p>
            </li>
          ))}
        </ul>
        <p className="help">
          Activar o quitar un plugin recarga el mundo con los cambios actuales (sin guardar). Quitar un plugin
          no borra sus datos: se conservan y vuelven a funcionar si lo activas de nuevo. Pendiente: plugins de
          la comunidad (Fase 7) y de servidores (Fase 9).
        </p>
        <button type="button" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </div>
  );
}
