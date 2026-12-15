import {
  eulerDegreesToQuat,
  Name,
  PhysicsBody,
  quatToEulerDegrees,
  Renderable,
  SpawnPoint,
  Transform,
  type ComponentData,
  type Editor,
  type Entity,
  type Shape,
  type World,
} from "@universe/engine";
import type { PluginHost } from "@universe/plugin-runtime";
import { NumberField, TextField, Vec3Field } from "./fields";
import { PluginFields } from "./PluginFields";

interface Props {
  editor: Editor;
  world: World;
  entity: Entity;
  host: PluginHost;
}

/** Propiedades de la entidad seleccionada. Cada cambio pasa por el editor (validado y con deshacer). */
export function Inspector({ editor, world, entity, host }: Props) {
  const name = world.get(entity, Name);
  const t = world.get(entity, Transform);
  const r = world.get(entity, Renderable);
  const body = world.get(entity, PhysicsBody);
  const spawn = world.get(entity, SpawnPoint);

  const safe = (fn: () => void) => {
    try {
      fn();
    } catch (err) {
      window.alert(`Valor no válido: ${(err as Error).message}`);
    }
  };
  const setTransform = (patch: Partial<ComponentData<typeof Transform>>) =>
    t && safe(() => editor.update(entity, Transform, { ...t, ...patch }));
  const setRenderable = (patch: Partial<ComponentData<typeof Renderable>>) =>
    r && safe(() => editor.update(entity, Renderable, { ...r, ...patch }));
  const setShape = (shape: Shape) => setRenderable({ shape });
  const setBody = (patch: Partial<ComponentData<typeof PhysicsBody>>) =>
    body && safe(() => editor.update(entity, PhysicsBody, { ...body, ...patch }));

  return (
    <div className="inspector">
      <div className="inspector-head">
        <span className="entity-id">#{entity}</span>
        <TextField
          label="Nombre"
          value={name?.value ?? ""}
          onCommit={(v) => safe(() => editor.update(entity, Name, { value: v }))}
        />
      </div>

      {t && (
        <section>
          <h3>Transformación</h3>
          <Vec3Field
            label="Posición"
            value={t.position}
            onCommit={(position) => setTransform({ position })}
          />
          {!spawn && (
            <>
              <Vec3Field
                label="Rotación °"
                step={5}
                value={quatToEulerDegrees(t.rotation)}
                onCommit={(e) => setTransform({ rotation: eulerDegreesToQuat(e) })}
              />
              <Vec3Field
                label="Escala"
                min={0.01}
                value={t.scale}
                onCommit={(scale) => setTransform({ scale })}
              />
            </>
          )}
        </section>
      )}

      {r && (
        <section>
          <h3>Forma</h3>
          <ShapeFields shape={r.shape} onChange={setShape} />
          <div className="row">
            <label className="field">
              <span>Color</span>
              <input
                type="color"
                value={r.material.color}
                onChange={(e) => setRenderable({ material: { ...r.material, color: e.target.value } })}
              />
            </label>
            <label className="field">
              <span>Estilo</span>
              <select
                value={r.material.style}
                onChange={(e) =>
                  setRenderable({
                    material: { ...r.material, style: e.target.value as typeof r.material.style },
                  })
                }
              >
                <option value="standard">sólido</option>
                <option value="grid">retícula</option>
                <option value="wireframe">aristas</option>
              </select>
            </label>
            <label className="field check">
              <input
                type="checkbox"
                checked={r.visible}
                onChange={(e) => setRenderable({ visible: e.target.checked })}
              />
              <span>Visible</span>
            </label>
          </div>
        </section>
      )}

      {r && r.shape.kind !== "model" && (
        <section>
          <h3>Física</h3>
          {body ? (
            <>
              <div className="row">
                <label className="field">
                  <span>Movimiento</span>
                  <select
                    value={body.motion}
                    onChange={(e) => {
                      const motion = e.target.value as typeof body.motion;
                      setBody({ motion, mass: motion === "dynamic" ? Math.max(body.mass, 1) : 0 });
                    }}
                  >
                    <option value="static">estático</option>
                    <option value="dynamic">dinámico</option>
                    <option value="animated">animado</option>
                  </select>
                </label>
                {body.motion === "dynamic" && (
                  <NumberField
                    label="Masa"
                    min={0.01}
                    value={body.mass}
                    onCommit={(mass) => setBody({ mass })}
                  />
                )}
              </div>
              <div className="row">
                <NumberField
                  label="Fricción"
                  min={0}
                  value={body.friction}
                  onCommit={(friction) => setBody({ friction })}
                />
                <NumberField
                  label="Rebote"
                  min={0}
                  step={0.05}
                  value={body.restitution}
                  onCommit={(restitution) => setBody({ restitution })}
                />
              </div>
              <button
                type="button"
                className="link"
                onClick={() => editor.removeComponent(entity, PhysicsBody)}
              >
                Quitar física (sin colisión)
              </button>
            </>
          ) : (
            <button
              type="button"
              className="link"
              onClick={() =>
                safe(() =>
                  editor.update(entity, PhysicsBody, {
                    motion: "static",
                    mass: 0,
                    shape: physicsShapeFor(r.shape),
                  }),
                )
              }
            >
              Añadir física (colisión)
            </button>
          )}
        </section>
      )}

      {spawn && (
        <section>
          <h3>Punto de aparición</h3>
          <TextField
            label="Etiqueta"
            value={spawn.tag}
            onCommit={(tag) => safe(() => editor.update(entity, SpawnPoint, { tag }))}
          />
        </section>
      )}

      <PluginFields editor={editor} world={world} entity={entity} host={host} safe={safe} />

      <div className="inspector-actions">
        <button type="button" onClick={() => editor.focusSelected()} title="F">
          Centrar
        </button>
        <button type="button" onClick={() => editor.duplicate(entity)} title="Ctrl+D">
          Duplicar
        </button>
        <button type="button" className="danger" onClick={() => editor.remove(entity)} title="Supr">
          Borrar
        </button>
      </div>
    </div>
  );
}

function ShapeFields({ shape, onChange }: { shape: Shape; onChange: (s: Shape) => void }) {
  switch (shape.kind) {
    case "box":
      return (
        <Vec3Field
          label="Tamaño"
          min={0.01}
          value={shape.size}
          onCommit={(size) => onChange({ ...shape, size })}
        />
      );
    case "sphere":
      return (
        <NumberField
          label="Diámetro"
          min={0.01}
          value={shape.diameter}
          onCommit={(diameter) => onChange({ ...shape, diameter })}
        />
      );
    case "cylinder":
      return (
        <div className="row">
          <NumberField
            label="Altura"
            min={0.01}
            value={shape.height}
            onCommit={(height) => onChange({ ...shape, height })}
          />
          <NumberField
            label="Diámetro"
            min={0.01}
            value={shape.diameter}
            onCommit={(diameter) => onChange({ ...shape, diameter })}
          />
        </div>
      );
    case "capsule":
      return (
        <div className="row">
          <NumberField
            label="Altura"
            min={0.01}
            value={shape.height}
            onCommit={(height) => onChange({ ...shape, height })}
          />
          <NumberField
            label="Radio"
            min={0.01}
            value={shape.radius}
            onCommit={(radius) => onChange({ ...shape, radius })}
          />
        </div>
      );
    case "torus":
      return (
        <div className="row">
          <NumberField
            label="Diámetro"
            min={0.01}
            value={shape.diameter}
            onCommit={(diameter) => onChange({ ...shape, diameter })}
          />
          <NumberField
            label="Grosor"
            min={0.01}
            value={shape.thickness}
            onCommit={(thickness) => onChange({ ...shape, thickness })}
          />
        </div>
      );
    case "model":
      return <p className="muted">Modelo: {shape.asset.slice(0, 60)}</p>;
  }
}

function physicsShapeFor(shape: Shape): "box" | "sphere" | "cylinder" | "capsule" | "convex-hull" | "mesh" {
  return shape.kind === "model" ? "convex-hull" : shape.kind === "torus" ? "mesh" : shape.kind;
}
