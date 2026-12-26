import { test, expect, _electron } from "@playwright/test";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";

// Prueba gráfica opcional. Cada ejecución utiliza un perfil vacío, sin abrir la biblioteca del jugador.
for (const renderer of ["auto", "webgl"]) {
  test("Movimiento en Electron " + renderer, async () => {
    const info = test.info();
    const cwd = resolve("../desktop");
    const data = await mkdtemp(join(tmpdir(), "universe-visual-"));
    const packed = process.env.UNIVERSE_EXE;
    const app = await _electron.launch({
      executablePath: packed ?? createRequire(join(cwd, "package.json"))("electron"),
      cwd,
      args: [...(packed ? [] : ["."]), "--user-data-dir=" + data],
    });
    try {
      const page = await app.firstWindow();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" || /needs to be imported|Shader compilation failed/i.test(m.text()))
          errors.push(m.text().slice(0, 500));
      });
      if (renderer === "webgl") {
        await page.evaluate(() =>
          localStorage.setItem("universe.settings", JSON.stringify({ renderer: "webgl", shadows: "medium" })),
        );
        await page.reload();
      }
      const canvas = page.getByLabel("Personaje en tercera persona");
      const state = async (name: string) =>
        expect(canvas).toHaveAttribute("data-motion", name, { timeout: 10000 });
      await state("idle");
      await expect(canvas).toHaveAttribute("data-renderer", renderer === "webgl" ? "webgl" : /webgpu|webgl/);
      await page.waitForTimeout(250);
      await page.screenshot({ path: info.outputPath("idle.png") });
      await page.keyboard.down("w");
      await state("walk");
      await page.keyboard.down("Shift");
      await state("run");
      await page.screenshot({ path: info.outputPath("run.png") });
      await page.keyboard.press("Space");
      await state("air");
      await page.waitForTimeout(200);
      await page.screenshot({ path: info.outputPath("leap.png") });
      await state("run");
      await page.keyboard.up("Shift");
      await page.keyboard.up("w");
      await state("idle");
      await page.keyboard.press("Space");
      await state("air");
      await page.screenshot({ path: info.outputPath("jump.png") });
      await state("idle");
      await page.keyboard.down("s");
      await state("walk");
      await page.waitForTimeout(300);
      await page.keyboard.up("s");
      await state("idle");
      await page.screenshot({ path: info.outputPath("front.png") });
      await expect(page.getByRole("button")).toHaveCount(1);
      expect(errors).toEqual([]);
    } finally {
      await app.close();
      await rm(data, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}
