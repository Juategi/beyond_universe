import { resetSettings, saveSettings, type Settings } from "../settings";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onBack: () => void;
}

/** Game controls (fixed for now). */
const BINDINGS: [string, string][] = [
  ["Move", "WASD / arrows"],
  ["Jump", "Space"],
  ["Run", "Shift"],
  ["Turn the camera", "drag with the mouse"],
  ["Zoom", "mouse wheel"],
  ["Play / edit", "Tab"],
  ["Save", "Ctrl+S"],
  ["Undo / redo", "Ctrl+Z / Ctrl+Y"],
  ["Move / rotate / scale", "1 / 2 / 3"],
  ["Back to the menu", "Esc"],
];

/** SETTINGS: saved immediately and applied when entering a world. */
export function SettingsScreen({ settings, onChange, onBack }: Props) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    const next = { ...settings, [key]: value };
    saveSettings(next);
    onChange(next);
  };

  return (
    <section className="settings" aria-label="Settings">
      <div className="worlds-head">
        <h2>SETTINGS</h2>
        <div className="group">
          <button type="button" onClick={() => onChange(resetSettings())}>
            Restore defaults
          </button>
          <button type="button" className="back" onClick={onBack}>
            Back · Esc
          </button>
        </div>
      </div>
      <p className="muted">Changes are saved immediately and apply when you enter a world.</p>

      <fieldset>
        <legend>GRAPHICS</legend>
        <label className="setting">
          <span>Rendering</span>
          <select
            value={settings.renderer}
            onChange={(e) => set("renderer", e.target.value as Settings["renderer"])}
          >
            <option value="auto">Automatic (WebGPU if available, otherwise WebGL2)</option>
            <option value="webgl">WebGL2</option>
          </select>
        </label>
        <label className="setting">
          <span>Resolution</span>
          <select
            value={settings.resolution}
            onChange={(e) => set("resolution", Number(e.target.value) as Settings["resolution"])}
          >
            <option value={1}>100%</option>
            <option value={0.75}>75% · faster</option>
            <option value={0.5}>50% · fastest</option>
          </select>
        </label>
        <label className="setting">
          <span>Dynamic shadows</span>
          <select
            value={settings.shadows}
            onChange={(e) => set("shadows", e.target.value as Settings["shadows"])}
          >
            <option value="high">High · 2048 px</option>
            <option value="medium">Medium · 1024 px</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="setting check">
          <input
            type="checkbox"
            checked={settings.atmosphere}
            onChange={(e) => set("atmosphere", e.target.checked)}
          />
          <span>Panoramic sky and fog</span>
        </label>
        <label className="setting check">
          <input
            type="checkbox"
            checked={settings.showStats}
            onChange={(e) => set("showStats", e.target.checked)}
          />
          <span>Show FPS and simulation tick</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>CAMERA</legend>
        {/* The label is separate from the <output>: inside a <label> it would bind to it and not to the range. */}
        <div className="setting">
          <span>
            <label htmlFor="camera-sensitivity">Sensitivity</label>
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
          <span>Invert vertical axis</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>CONTROLS</legend>
        <dl className="bindings">
          {BINDINGS.map(([action, keys]) => (
            <div key={action}>
              <dt>{action}</dt>
              <dd>{keys}</dd>
            </div>
          ))}
        </dl>
        <p className="pending">Changing the keys: pending.</p>
      </fieldset>

      <fieldset>
        <legend>AUDIO</legend>
        <p className="pending">Pending: the universe has no sound yet.</p>
      </fieldset>
    </section>
  );
}
