import { test, expect, _electron } from "@playwright/test";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";

// Prueba gráfica opcional. Cada ejecución utiliza un perfil vacío, sin abrir la biblioteca del jugador.
for (const [renderer, shadows] of [
  ["auto", "high"],
  ["webgl", "medium"],
] as const) {
  test(`Iluminación, selección y cámara en Electron (${renderer}, ${shadows})`, async () => {
    const info = test.info();
    const cwd = resolve("../desktop");
    const data = await mkdtemp(join(tmpdir(), "universe-visual-"));
    const app = await _electron.launch({
      executablePath: createRequire(join(cwd, "package.json"))("electron"),
      cwd,
      args: ["dist/main.js", "--user-data-dir=" + data],
    });
    try {
      const page = await app.firstWindow();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" || /needs to be imported|Shader compilation failed/i.test(m.text()))
          errors.push(m.text().slice(0, 500));
      });
      const click = (name: string | RegExp) => page.getByRole("button", { name }).click();
      await click(/SETTINGS/);
      await page.getByLabel("Renderizado").selectOption(renderer);
      await page.getByLabel("Sombras dinámicas").selectOption(shadows);
      await click(/Volver/);
      await click(/PLAY/);
      await click(/MUNDOS LOCALES/);
      for (const name of ["Genesis", "Circuito"]) {
        await page
          .getByRole("listitem", { name, exact: true })
          .getByRole("button", { name: "JUGAR" })
          .click();
        const stats = page.getByText(/fps · tick/);
        await expect(stats).toHaveText(/web(gpu|gl) · \d+ fps · tick [1-9]\d{2,}/, { timeout: 20000 });
        if (renderer === "webgl") await expect(stats).toContainText("webgl");
        await page.screenshot({ path: info.outputPath(name + ".png") });
        if (name === "Genesis") {
          await click("EDITAR");
          const canvas = page.getByLabel("Mundo 3D");
          const bounds = (await canvas.boundingBox())!;
          // La caja de Genesis queda 2,5 m a la derecha y 6 m por delante de la salida.
          const x = bounds.width / 2 + bounds.height * 0.197;
          const y = bounds.height * 0.525;
          await canvas.click({ position: { x, y } });
          await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Caja");
          // Arrastra la flecha vertical y deshaz la edición antes de volver a jugar.
          const arrow = { x: bounds.x + x, y: bounds.y + bounds.height * 0.41 };
          await page.mouse.move(arrow.x, arrow.y);
          await page.mouse.down();
          await page.mouse.move(arrow.x, arrow.y - 60, { steps: 12 });
          await page.mouse.up();
          await expect(page.getByRole("button", { name: "Deshacer" })).toBeEnabled();
          await click("Deshacer");
          await page.keyboard.press("Tab");
          await expect(page.getByText(/WASD \/ flechas/)).toBeVisible();
        } else {
          await page.keyboard.down("w");
          try {
            await expect(page.getByText(/Anillo 2/)).toBeVisible({ timeout: 15000 });
          } finally {
            await page.keyboard.up("w");
          }
        }
        await click("ESC · MENÚ");
      }
      expect(errors).toEqual([]);
    } finally {
      await app.close();
      await rm(data, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}
