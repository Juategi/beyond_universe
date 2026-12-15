import { Quaternion } from "@babylonjs/core/Maths/math.vector.js";
import type { Quat, Vec3 } from "./components/core.js";

const DEG = 180 / Math.PI;
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Cuaternión → ángulos de Euler en grados (convención de Babylon). */
export function quatToEulerDegrees(q: Quat): Vec3 {
  const e = new Quaternion(q[0], q[1], q[2], q[3]).toEulerAngles();
  return [round(e.x * DEG), round(e.y * DEG), round(e.z * DEG)];
}

/** Ángulos de Euler en grados → cuaternión. */
export function eulerDegreesToQuat(e: Vec3): Quat {
  const q = Quaternion.FromEulerAngles(e[0] / DEG, e[1] / DEG, e[2] / DEG);
  return [q.x, q.y, q.z, q.w];
}
