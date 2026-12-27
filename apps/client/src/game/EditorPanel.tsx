import type { Editor, EditorState, GizmoMode, PlaceableKind, World } from "@universe/engine";
import type { PluginHost } from "@universe/plugin-runtime";
import { Inspector } from "./Inspector";

const PALETTE: { kind: PlaceableKind; label: string }[] = [
  { kind: "box", label: "Cube" },
  { kind: "sphere", label: "Sphere" },
  { kind: "cylinder", label: "Cylinder" },
  { kind: "capsule", label: "Capsule" },
  { kind: "spawn", label: "Spawn point" },
];

const GIZMOS: { mode: GizmoMode; label: string; key: string }[] = [
  { mode: "position", label: "Move", key: "1" },
  { mode: "rotation", label: "Rotate", key: "2" },
  { mode: "scale", label: "Scale", key: "3" },
];

interface Props {
  editor: Editor;
  world: World;
  state: EditorState;
  host: PluginHost;
}

export function EditorPanel({ editor, world, state, host }: Props) {
  const prefabs = host.prefabs;
  return (
    <>
      <aside className="panel panel-left">
        <h2>Add</h2>
        <div className="palette">
          {PALETTE.map((p) => (
            <button key={p.kind} type="button" onClick={() => editor.place(p.kind)}>
              {p.label}
            </button>
          ))}
        </div>
        {prefabs.length > 0 && (
          <div className="palette palette-plugins">
            {prefabs.map((p) => (
              <button
                key={`${p.pluginId}:${p.id}`}
                type="button"
                title={`${p.description ?? ""} (plugin ${p.pluginId})`.trim()}
                onClick={() => {
                  try {
                    editor.placePrefab(p);
                  } catch (err) {
                    window.alert(`Could not place it: ${(err as Error).message}`);
                  }
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
        <h2>Tool</h2>
        <div className="segmented">
          {GIZMOS.map((g) => (
            <button
              key={g.mode}
              type="button"
              className={state.gizmo === g.mode ? "active" : ""}
              onClick={() => editor.setGizmo(g.mode)}
              title={`Key ${g.key}`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <p className="help">
          Click: select · WASD: move the view · drag: orbit · wheel: zoom · F: center · Del: delete · Ctrl+D:
          duplicate · Ctrl+Z / Ctrl+Y: undo / redo
        </p>
      </aside>
      <aside className="panel panel-right">
        {state.selected !== null && world.exists(state.selected) ? (
          <Inspector
            key={`${state.selected}-${state.version}`}
            editor={editor}
            world={world}
            entity={state.selected}
            host={host}
          />
        ) : (
          <p className="muted">Select an object with the mouse or add a new one.</p>
        )}
      </aside>
    </>
  );
}
