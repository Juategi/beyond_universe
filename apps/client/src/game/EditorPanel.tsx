import type { Editor, EditorState, GizmoMode, PlaceableKind, World } from "@universe/engine";
import { Inspector } from "./Inspector";

const PALETTE: { kind: PlaceableKind; label: string }[] = [
  { kind: "box", label: "Cubo" },
  { kind: "sphere", label: "Esfera" },
  { kind: "cylinder", label: "Cilindro" },
  { kind: "capsule", label: "Cápsula" },
  { kind: "spawn", label: "Aparición" },
];

const GIZMOS: { mode: GizmoMode; label: string; key: string }[] = [
  { mode: "position", label: "Mover", key: "1" },
  { mode: "rotation", label: "Rotar", key: "2" },
  { mode: "scale", label: "Escalar", key: "3" },
];

export function EditorPanel({ editor, world, state }: { editor: Editor; world: World; state: EditorState }) {
  return (
    <>
      <aside className="panel panel-left">
        <h2>Añadir</h2>
        <div className="palette">
          {PALETTE.map((p) => (
            <button key={p.kind} type="button" onClick={() => editor.place(p.kind)}>
              {p.label}
            </button>
          ))}
        </div>
        <h2>Herramienta</h2>
        <div className="segmented">
          {GIZMOS.map((g) => (
            <button
              key={g.mode}
              type="button"
              className={state.gizmo === g.mode ? "active" : ""}
              onClick={() => editor.setGizmo(g.mode)}
              title={`Tecla ${g.key}`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <p className="help">
          Clic: seleccionar · WASD: mover la vista · arrastrar: orbitar · rueda: zoom · F: centrar · Supr:
          borrar · Ctrl+D: duplicar · Ctrl+Z / Ctrl+Y: deshacer / rehacer
        </p>
      </aside>
      <aside className="panel panel-right">
        {state.selected !== null && world.exists(state.selected) ? (
          <Inspector
            key={`${state.selected}-${state.version}`}
            editor={editor}
            world={world}
            entity={state.selected}
          />
        ) : (
          <p className="muted">Selecciona un objeto con el ratón o añade uno nuevo.</p>
        )}
      </aside>
    </>
  );
}
