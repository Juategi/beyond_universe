import type { PluginHost, PluginInfo, ResolveIssue } from "@universe/plugin-runtime";
import { CAPABILITIES } from "@universe/plugin-sdk";
import { useEffect, useState } from "react";
import { PLUGIN_CATALOG } from "./plugins";

interface Props {
  host: PluginHost;
  lock: Readonly<Record<string, string>>;
  issues: ResolveIssue[];
  onToggle: (id: string, enable: boolean) => void;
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
export function PluginsDialog({ host, lock, issues, onToggle, onClose }: Props) {
  const [infos, setInfos] = useState(() => host.plugins());
  useEffect(() => {
    const timer = window.setInterval(() => setInfos(host.plugins()), 500);
    return () => window.clearInterval(timer);
  }, [host]);

  const missing = Object.keys(lock).filter((id) => !PLUGIN_CATALOG.some((c) => c.manifest.id === id));

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog wide" role="dialog" aria-label="Plugins" onClick={(e) => e.stopPropagation()}>
        <h2>Plugins del mundo</h2>
        <p className="help">
          Cada plugin se ejecuta aislado en su propio worker, sin acceso a la red, al DOM ni al motor. Solo
          puede hacer lo que permiten sus capacidades, y el motor valida cada cambio que propone.
        </p>
        <ul className="plugins">
          {PLUGIN_CATALOG.map(({ manifest, description }) => {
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
