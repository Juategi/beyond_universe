import type { ComponentType, Editor, Entity, World } from "@universe/engine";
import type { FieldSchema, PluginHost } from "@universe/plugin-runtime";
import { NumberField, TextField, Vec3Field } from "./fields";

interface Props {
  editor: Editor;
  world: World;
  entity: Entity;
  host: PluginHost;
  safe: (fn: () => void) => void;
}

/** Componentes de plugins de la entidad: formulario generado a partir de su esquema, y datos huérfanos. */
export function PluginFields({ editor, world, entity, host, safe }: Props) {
  const components = world
    .componentsOf(entity)
    .map(({ name, data }) => ({
      name,
      data: data as Record<string, unknown>,
      info: host.describeComponent(name),
    }))
    .filter((c) => c.info);
  const orphans = [...world.orphansOf(entity)];
  const addable = world.registry
    .names()
    .filter((name) => host.describeComponent(name) && !components.some((c) => c.name === name));

  const add = (name: string) =>
    safe(() => {
      const type = world.registry.get(name)!;
      editor.update(entity, type, type.schema.parse({}) as never);
    });

  return (
    <>
      {components.map(({ name, data, info }) => {
        const type = world.registry.get(name) as ComponentType;
        const schema = info!.schema;
        const set = (key: string, value: unknown) =>
          safe(() => editor.update(entity, type, { ...data, [key]: value }));
        return (
          <section key={name}>
            <h3 title={`Plugin ${info!.pluginId}`}>{name}</h3>
            {schema.type === "object" &&
              Object.entries(schema.properties).map(([key, field]) => (
                <Field key={key} name={key} field={field} value={data[key]} onCommit={(v) => set(key, v)} />
              ))}
            <button type="button" className="link" onClick={() => editor.removeComponent(entity, type)}>
              Quitar componente
            </button>
          </section>
        );
      })}
      {orphans.length > 0 && (
        <section>
          <h3>Datos sin plugin</h3>
          {orphans.map(([name, orphan]) => (
            <p key={name} className="muted" title={orphan.reason}>
              {name} (v{orphan.version}): se conserva sin usar. {orphan.reason}
            </p>
          ))}
        </section>
      )}
      {addable.length > 0 && (
        <section>
          <label className="field">
            <span>Añadir componente de plugin</span>
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) add(e.target.value);
              }}
            >
              <option value="">—</option>
              {addable.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
    </>
  );
}

export function Field({
  name,
  field,
  value,
  onCommit,
}: {
  name: string;
  field: FieldSchema;
  value: unknown;
  onCommit: (value: unknown) => void;
}) {
  const label = field.title ?? name;
  const title = field.description;
  switch (field.type) {
    case "number":
    case "integer":
      return (
        <div title={title}>
          <NumberField
            label={label}
            value={typeof value === "number" ? value : 0}
            step={field.type === "integer" ? 1 : 0.1}
            {...(field.minimum !== undefined ? { min: field.minimum } : {})}
            onCommit={(v) => onCommit(field.type === "integer" ? Math.round(v) : v)}
          />
        </div>
      );
    case "boolean":
      return (
        <label className="field check" title={title}>
          <input type="checkbox" checked={value === true} onChange={(e) => onCommit(e.target.checked)} />
          <span>{label}</span>
        </label>
      );
    case "string":
      return field.enum ? (
        <label className="field" title={title}>
          <span>{label}</span>
          <select value={String(value ?? "")} onChange={(e) => onCommit(e.target.value)}>
            {field.enum.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div title={title}>
          <TextField label={label} value={String(value ?? "")} onCommit={onCommit} />
        </div>
      );
    case "tuple":
      if (field.items.length === 3 && field.items.every((i) => i.type === "number" || i.type === "integer"))
        return (
          <div title={title}>
            <Vec3Field label={label} value={value as [number, number, number]} onCommit={onCommit} />
          </div>
        );
      return <ReadOnly label={label} value={value} />;
    default:
      return <ReadOnly label={label} value={value} />;
  }
}

function ReadOnly({ label, value }: { label: string; value: unknown }) {
  return (
    <p className="muted">
      {label}: <code>{JSON.stringify(value)}</code> (se edita en el archivo del mundo)
    </p>
  );
}
