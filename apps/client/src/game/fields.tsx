import { useState, type KeyboardEvent } from "react";

/** Campo numérico que confirma el valor al salir del campo o pulsar Enter (una sola entrada de deshacer). */
export function NumberField({
  label,
  value,
  onCommit,
  step = 0.1,
  min,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  step?: number;
  min?: number;
}) {
  // Mientras se escribe se muestra el borrador; si no, el valor real (sin copiar props a estado).
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? format(value);

  const commit = () => {
    if (draft === null) return;
    const parsed = Number(draft.replace(",", "."));
    setDraft(null);
    if (Number.isFinite(parsed) && parsed !== value && (min === undefined || parsed >= min)) onCommit(parsed);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
    if (e.key === "Escape") {
      setDraft(null);
      (e.target as HTMLInputElement).blur();
    }
  };

  return (
    <label className="field num">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKey}
      />
    </label>
  );
}

export function Vec3Field({
  label,
  value,
  onCommit,
  step,
  min,
}: {
  label: string;
  value: [number, number, number];
  onCommit: (value: [number, number, number]) => void;
  step?: number;
  min?: number;
}) {
  const set = (i: number) => (v: number) => {
    const next: [number, number, number] = [...value];
    next[i] = v;
    onCommit(next);
  };
  return (
    <div className="vec3">
      <span className="vec3-label">{label}</span>
      {(["x", "y", "z"] as const).map((axis, i) => (
        <NumberField
          key={axis}
          label={axis}
          value={value[i]!}
          onCommit={set(i)}
          {...(step !== undefined ? { step } : {})}
          {...(min !== undefined ? { min } : {})}
        />
      ))}
    </div>
  );
}

export function TextField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() && draft.trim() !== value) onCommit(draft.trim());
  };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        maxLength={64}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

function format(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}
