import type { RenderableData, TransformData, Vec3 } from "@universe/plugin-sdk";

/** Zona de lanzamiento de una plataforma: círculo horizontal y altura de su cara superior. */
export interface PadArea {
  x: number;
  z: number;
  top: number;
  radius: number;
}

/** Calcula la zona a partir de la forma visible (cilindro, caja o esfera) y la escala. Ignora la rotación. */
export function padArea(t: TransformData, r: RenderableData): PadArea {
  const [sx, sy, sz] = t.scale;
  const wide = Math.max(Math.abs(sx), Math.abs(sz));
  let halfHeight = 0.1 * Math.abs(sy);
  let radius = 0.9 * wide;
  const shape = r.shape;
  if (shape.kind === "cylinder") {
    halfHeight = (shape.height / 2) * Math.abs(sy);
    radius = (shape.diameter / 2) * wide;
  } else if (shape.kind === "box") {
    halfHeight = (shape.size[1] / 2) * Math.abs(sy);
    radius = Math.min(shape.size[0] * Math.abs(sx), shape.size[2] * Math.abs(sz)) / 2;
  } else if (shape.kind === "sphere") {
    halfHeight = (shape.diameter / 2) * Math.abs(sy);
    radius = (shape.diameter / 2) * wide;
  }
  return { x: t.position[0], z: t.position[2], top: t.position[1] + halfHeight, radius };
}

/** ¿Está un punto de apoyo (pies de un personaje, base de un objeto) sobre la plataforma? */
export function isOnPad(area: PadArea, foot: Vec3, margin = 0): boolean {
  const distance = Math.hypot(foot[0] - area.x, foot[2] - area.z);
  return distance <= area.radius + margin && foot[1] >= area.top - 0.25 && foot[1] <= area.top + 0.35;
}

/** Mitad de la altura de una forma, para saber dónde está la base de un objeto. */
export function halfHeightOf(r: RenderableData, scaleY: number): number {
  const s = r.shape;
  const h =
    s.kind === "box"
      ? s.size[1]
      : s.kind === "sphere"
        ? s.diameter
        : s.kind === "torus"
          ? s.thickness
          : s.kind === "model"
            ? 1
            : s.height;
  return (h / 2) * Math.abs(scaleY);
}
