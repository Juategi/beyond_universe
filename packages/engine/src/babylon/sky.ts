import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture.js";
import { Texture } from "@babylonjs/core/Materials/Textures/texture.js";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder.js";
import type { Scene } from "@babylonjs/core/scene.js";

// Franja ecuatorial de 45°. Los polos prolongan el primer y el último píxel.
const width = 4096;
const height = 512;
const horizon = height / 2;
const front = width * 0.75;
const tau = Math.PI * 2;

function planet(ctx: CanvasRenderingContext2D, random: () => number) {
  ctx.save();
  ctx.translate(front - 192, horizon - 80);
  ctx.rotate(-0.31);
  const rings = (start: number) => {
    for (const [radius, thickness, color] of [
      [79, 1, "#ffeaca88"],
      [87, 9, "#ffe0be55"],
      [94, 3, "#fff5db99"],
      [100, 1, "#ffefd899"],
      [105, 4, "#ffe1de66"],
      [114, 1, "#ffefdfbb"],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.16, 0, start, start + Math.PI);
      ctx.lineWidth = thickness;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  };
  rings(Math.PI);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, tau);
  const surface = ctx.createRadialGradient(-23, -10, 4, -23, -10, 81);
  surface.addColorStop(0, "#354978");
  surface.addColorStop(0.65, "#5e72a3");
  surface.addColorStop(0.9, "#dc9f9e");
  surface.addColorStop(1, "#fff1c8");
  ctx.fillStyle = surface;
  ctx.shadowColor = "#ffd1b9";
  ctx.shadowBlur = 20;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();
  for (let y = -56; y < 56; y += 1 + random() * 4) {
    ctx.beginPath();
    ctx.ellipse(0, y, 65, 9, 0, 0, Math.PI);
    ctx.strokeStyle = random() < 0.5 ? "#ffeed51a" : "#18285522";
    ctx.lineWidth = random() * 3;
    ctx.stroke();
  }
  ctx.restore();
  rings(0);
  ctx.restore();
}

/** Perfiles periódicos para que no se note el cierre de la panorámica. */
function mountains(ctx: CanvasRenderingContext2D, random: () => number) {
  for (const [base, amplitude, color, face] of [
    [241, 46, "#8785ac", "#c999a8"],
    [249, 35, "#606f99", "#9d89a4"],
    [258, 24, "#3e527b", "#66698d"],
  ] as const) {
    const peaks = Array.from({ length: 64 }, () => random());
    let lastY = base - amplitude * peaks[0]!;
    for (let x = 8; x <= width; x += 8) {
      const i = Math.floor(x / 64);
      const f = (x % 64) / 64;
      const y =
        base - amplitude * ((1 - f) * peaks[i % 64]! + f * peaks[(i + 1) % 64]!) + (f ? random() * 8 : 0);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - 9, horizon + 16);
      ctx.lineTo(x - 9, lastY);
      ctx.lineTo(x, y);
      ctx.lineTo(x, horizon + 16);
      ctx.fill();
      if (y > lastY) {
        ctx.fillStyle = face;
        ctx.beginPath();
        ctx.moveTo(x - 8, lastY);
        ctx.lineTo(x, y);
        ctx.lineTo(x - 8 + random() * 6, y + random() * 12);
        ctx.fill();
      }
      lastY = y;
    }
  }
}

function paintSky(ctx: CanvasRenderingContext2D, sky: Color3) {
  let seed = 173;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const backdrop = ctx.createLinearGradient(0, 0, 0, horizon);
  backdrop.addColorStop(0, sky.toHexString());
  backdrop.addColorStop(0.5, Color3.Lerp(sky, Color3.FromHexString("#34518e"), 0.8).toHexString());
  backdrop.addColorStop(0.73, "#718fc5");
  backdrop.addColorStop(0.89, "#efadac");
  backdrop.addColorStop(1, "#ffe4ba");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 2700; i++) {
    const y = 5 + random() * 180;
    ctx.globalAlpha = random() * Math.min(y / 25, 1, (190 - y) / 75);
    ctx.fillStyle = "#fff9e8";
    const r = random() ** 5 * 1.5 + 0.55;
    ctx.fillRect(random() * width, y, r, r);
  }
  ctx.globalAlpha = 1;
  planet(ctx, random);
  const x = front + 300;
  const y = horizon - 57;
  const light = ctx.createRadialGradient(x, y, 10, x, y, 192);
  light.addColorStop(0, "#fff3c9");
  light.addColorStop(0.24, "#ffb66da0");
  light.addColorStop(1, "#ff998300");
  ctx.fillStyle = light;
  ctx.fillRect(x - 192, y - 192, 384, 384);
  ctx.fillStyle = "#fffde6";
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, tau);
  ctx.fill();
  mountains(ctx, random);
  const mist = ctx.createLinearGradient(0, horizon - 39, 0, horizon + 15);
  mist.addColorStop(0, "#9cb6df00");
  mist.addColorStop(1, Color3.Lerp(sky, Color3.FromHexString("#91aacf"), 0.86).toHexString());
  ctx.fillStyle = mist;
  ctx.fillRect(0, horizon - 39, width, height);
}

export function createSky(scene: Scene, sky: Color3) {
  const texture = new DynamicTexture("panorama", { width, height }, scene, true);
  paintSky(texture.getContext() as CanvasRenderingContext2D, sky);
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  texture.vScale = 4;
  texture.vOffset = -1.5;
  texture.update(false);
  const dome = CreateSphere("sky", { diameter: 16000, segments: 48 }, scene);
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;
  const material = new StandardMaterial("sky", scene);
  material.backFaceCulling = false;
  material.disableLighting = true;
  material.emissiveTexture = texture;
  dome.material = material;
  return dome;
}
