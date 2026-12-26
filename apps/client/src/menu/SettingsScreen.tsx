import { resetSettings, saveSettings, type Settings } from "../settings";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onBack: () => void;
}

/** Controles del juego (de momento fijos). */
const BINDINGS: [string, string][] = [
  ["Moverse", "WASD / flechas"],
  ["Saltar", "Espacio"],
  ["Correr", "Shift"],
  ["Girar la cámara", "arrastrar con el ratón"],
  ["Zoom", "rueda del ratón"],
  ["Jugar / editar", "Tab"],
  ["Guardar", "Ctrl+S"],
  ["Deshacer / rehacer", "Ctrl+Z / Ctrl+Y"],
  ["Mover / rotar / escalar", "1 / 2 / 3"],
  ["Volver al menú", "Esc"],
];

/** SETTINGS: se guardan al momento y se aplican al entrar en un mundo. */
export function SettingsScreen({ settings, onChange, onBack }: Props) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    const next = { ...settings, [key]: value };
    saveSettings(next);
    onChange(next);
  };

  return (
    <section className="settings" aria-label="Ajustes">
      <div className="worlds-head">
        <h2>SETTINGS</h2>
        <div className="group">
          <button type="button" onClick={() => onChange(resetSettings())}>
            Restablecer valores
          </button>
          <button type="button" className="back" onClick={onBack}>
            Volver · Esc
          </button>
        </div>
      </div>
      <p className="muted">Los cambios se guardan al momento y se aplican al entrar en un mundo.</p>

      <fieldset>
        <legend>GRÁFICOS</legend>
        <label className="setting">
          <span>Renderizado</span>
          <select
            value={settings.renderer}
            onChange={(e) => set("renderer", e.target.value as Settings["renderer"])}
          >
            <option value="auto">Automático (WebGPU si está disponible, si no WebGL2)</option>
            <option value="webgl">WebGL2</option>
          </select>
        </label>
        <label className="setting">
          <span>Resolución</span>
          <select
            value={settings.resolution}
            onChange={(e) => set("resolution", Number(e.target.value) as Settings["resolution"])}
          >
            <option value={1}>100 %</option>
            <option value={0.75}>75 % · más rápido</option>
            <option value={0.5}>50 % · el más rápido</option>
          </select>
        </label>
        <label className="setting">
          <span>Sombras dinámicas</span>
          <select
            value={settings.shadows}
            onChange={(e) => set("shadows", e.target.value as Settings["shadows"])}
          >
            <option value="high">Altas · 2048 px</option>
            <option value="medium">Medias · 1024 px</option>
            <option value="off">Desactivadas</option>
          </select>
        </label>
        <label className="setting check">
          <input
            type="checkbox"
            checked={settings.atmosphere}
            onChange={(e) => set("atmosphere", e.target.checked)}
          />
          <span>Cielo panorámico y niebla</span>
        </label>
        <label className="setting check">
          <input
            type="checkbox"
            checked={settings.showStats}
            onChange={(e) => set("showStats", e.target.checked)}
          />
          <span>Mostrar FPS y tick de simulación</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>CÁMARA</legend>
        {/* La etiqueta va aparte del <output>: dentro de un <label> se asociaría a él y no al rango. */}
        <div className="setting">
          <span>
            <label htmlFor="camera-sensitivity">Sensibilidad</label>
            <output htmlFor="camera-sensitivity">{settings.cameraSensitivity.toFixed(2)}×</output>
          </span>
          <input
            id="camera-sensitivity"
            type="range"
            min={0.25}
            max={3}
            step={0.25}
            value={settings.cameraSensitivity}
            onChange={(e) => set("cameraSensitivity", Number(e.target.value))}
          />
        </div>
        <label className="setting check">
          <input
            type="checkbox"
            checked={settings.invertY}
            onChange={(e) => set("invertY", e.target.checked)}
          />
          <span>Invertir el eje vertical</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>CONTROLES</legend>
        <dl className="bindings">
          {BINDINGS.map(([action, keys]) => (
            <div key={action}>
              <dt>{action}</dt>
              <dd>{keys}</dd>
            </div>
          ))}
        </dl>
        <p className="pending">Cambiar las teclas: pendiente.</p>
      </fieldset>

      <fieldset>
        <legend>AUDIO</legend>
        <p className="pending">Pendiente: el universo todavía no tiene sonido.</p>
      </fieldset>
    </section>
  );
}
