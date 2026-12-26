import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** Sin GPU: el motor usa NullEngine. */
const open = (page: Page) => page.goto("/?renderer=null");

const mainMenu = (page: Page) => page.getByRole("navigation", { name: "Menú principal" });
const playMenu = (page: Page) => page.getByRole("navigation", { name: "Jugar" });
const option = (nav: ReturnType<Page["getByRole"]>, label: string) =>
  nav.locator("button", { hasText: label });
const worldRow = (page: Page, name: string) =>
  page.getByRole("list").first().getByRole("listitem", { name, exact: true });

async function toWorlds(page: Page) {
  await open(page);
  await option(mainMenu(page), "PLAY").click();
  await option(playMenu(page), "MUNDOS LOCALES").click();
  await expect(page.getByRole("region", { name: "Mundos locales" })).toBeVisible();
}

test.describe("menú principal", () => {
  test("las cuatro secciones principales están disponibles", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { name: "UNIVERSE" })).toBeVisible();
    await expect(option(mainMenu(page), "PLAY")).toBeEnabled();
    await expect(option(mainMenu(page), "SETTINGS")).toBeEnabled();
    for (const label of ["COMMUNITY", "CONTRIBUTE"])
      await expect(option(mainMenu(page), label)).toBeEnabled();
  });

  test("PLAY: mundos locales; conectar y explorar servidores; se vuelve con VOLVER y con Esc", async ({
    page,
  }) => {
    await open(page);
    await option(mainMenu(page), "PLAY").click();
    await expect(page.getByLabel("Estás en")).toHaveText("UNIVERSE / PLAY");
    await expect(option(playMenu(page), "MUNDOS LOCALES")).toBeEnabled();
    await expect(playMenu(page).getByRole("button", { name: /HOSTEAR PARTIDA/ })).toHaveCount(0);
    for (const label of ["CONECTAR A SERVIDOR", "EXPLORAR SERVIDORES"]) {
      await expect(option(playMenu(page), label)).toBeEnabled();
    }
    await option(playMenu(page), "VOLVER").click();
    await expect(mainMenu(page)).toBeVisible();

    await option(mainMenu(page), "PLAY").click();
    await option(playMenu(page), "MUNDOS LOCALES").click();
    await expect(page.getByLabel("Estás en")).toHaveText("UNIVERSE / PLAY / MUNDOS LOCALES");
    await page.keyboard.press("Escape");
    await expect(playMenu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mainMenu(page)).toBeVisible();
  });
});

test.describe("mundos locales", () => {
  test("muestra los mundos semilla sin guardar", async ({ page }) => {
    await toWorlds(page);
    for (const [name, mode] of [
      ["Genesis", "modo libre"],
      ["Circuito", "checkpoint-race"],
    ] as const) {
      const row = worldRow(page, name);
      await expect(row).toContainText("original · sin guardar");
      await expect(row).toContainText(mode);
      // Sin guardar no hay nada que llevar a la papelera.
      await expect(row.getByRole("button", { name: "Papelera" })).toHaveCount(0);
    }
  });

  test("crear, renombrar, duplicar, papelera, restaurar y eliminar; todo sobrevive a recargar", async ({
    page,
  }) => {
    await toWorlds(page);

    await page.getByRole("button", { name: "Nuevo mundo" }).click();
    const form = page.getByRole("form", { name: "Nuevo mundo" });
    await form.getByLabel("Nombre").fill("Mi isla");
    await form.getByLabel("Plantilla").selectOption("circuito");
    await form.getByRole("button", { name: "Crear" }).click();
    await expect(page.getByRole("status")).toContainText("Mundo creado: «Mi isla» (mi-isla)");
    await expect(worldRow(page, "Mi isla")).toContainText("1 revisión");
    await expect(worldRow(page, "Mi isla")).toContainText("checkpoint-race");

    // Un nombre vacío no se acepta.
    await page.getByRole("button", { name: "Nuevo mundo" }).click();
    await form.getByLabel("Nombre").fill("   ");
    await form.getByRole("button", { name: "Crear" }).click();
    await expect(page.getByRole("status")).toHaveText("El mundo necesita un nombre.");
    await form.getByRole("button", { name: "Cancelar" }).click();

    await worldRow(page, "Mi isla").getByRole("button", { name: "Renombrar" }).click();
    await page.getByLabel("Nuevo nombre").fill("Isla renombrada");
    await page.getByRole("form", { name: "Renombrar" }).getByRole("button", { name: "Renombrar" }).click();
    await expect(worldRow(page, "Isla renombrada")).toContainText("2 revisiones");

    await worldRow(page, "Isla renombrada").getByRole("button", { name: "Duplicar" }).click();
    await expect(page.getByLabel("Nombre de la copia")).toHaveValue("Isla renombrada (copia)");
    await page.getByRole("form", { name: "Duplicar" }).getByRole("button", { name: "Duplicar" }).click();
    await expect(worldRow(page, "Isla renombrada (copia)")).toContainText("1 revisión");

    // La papelera oculta el mundo sin borrarlo.
    await worldRow(page, "Isla renombrada (copia)").getByRole("button", { name: "Papelera" }).click();
    await expect(worldRow(page, "Isla renombrada (copia)")).toHaveCount(0);
    const trash = page.locator("details.trash");
    await trash.getByText("Papelera (1)").click();
    const trashed = trash.getByRole("listitem", { name: "Isla renombrada (copia)" });
    await trashed.getByRole("button", { name: "Restaurar" }).click();
    await expect(worldRow(page, "Isla renombrada (copia)")).toBeVisible();
    await expect(trash).toHaveCount(0);

    // Eliminar para siempre pide confirmación; si se cancela, no pasa nada.
    await worldRow(page, "Isla renombrada (copia)").getByRole("button", { name: "Papelera" }).click();
    await trash.getByText("Papelera (1)").click();
    page.once("dialog", (d) => void d.dismiss());
    await trashed.getByRole("button", { name: "Eliminar para siempre" }).click();
    await expect(trashed).toBeVisible();
    page.once("dialog", (d) => {
      expect(d.message()).toContain("no se puede deshacer");
      void d.accept();
    });
    await trashed.getByRole("button", { name: "Eliminar para siempre" }).click();
    await expect(page.getByRole("status")).toContainText("eliminado definitivamente");
    await expect(trash).toHaveCount(0);

    await page.reload();
    await option(mainMenu(page), "PLAY").click();
    await option(playMenu(page), "MUNDOS LOCALES").click();
    await expect(worldRow(page, "Isla renombrada")).toContainText("2 revisiones");
    await expect(worldRow(page, "Isla renombrada (copia)")).toHaveCount(0);
  });

  test("importa un .world como mundo nuevo y rechaza archivos que no lo son", async ({ page }) => {
    await toWorlds(page);
    const seed = JSON.parse(
      readFileSync(new URL("../../../worlds/genesis.world.json", import.meta.url), "utf8"),
    ) as Record<string, unknown>;
    const input = page.getByLabel("Archivo .world para importar");

    await input.setInputFiles({
      name: "lejano.world",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...seed, id: "lejano", name: "Mundo lejano" })),
    });
    await expect(page.getByRole("status")).toHaveText("Importado «Mundo lejano» como mundo nuevo.");
    await expect(worldRow(page, "Mundo lejano")).toContainText("1 revisión");

    await input.setInputFiles({
      name: "roto.world",
      mimeType: "application/json",
      buffer: Buffer.from("{roto"),
    });
    await expect(page.getByRole("status")).toContainText("no es un archivo .world válido");

    await input.setInputFiles({
      name: "otro.world",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ hola: "mundo" })),
    });
    await expect(page.getByRole("status")).not.toContainText("Importado");
    await expect(page.getByRole("list").first().getByRole("listitem")).toHaveCount(3);
  });

  test("jugar un mundo, guardarlo y volver a la lista", async ({ page }) => {
    await toWorlds(page);
    await worldRow(page, "Genesis").getByRole("button", { name: "JUGAR" }).click();
    await expect(page.getByText(/null · \d+ fps · tick \d+/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("GENESIS", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("status")).toHaveText("Guardado · revisión 1");
    await page.getByRole("button", { name: "ESC · MENÚ" }).click();

    await expect(worldRow(page, "Genesis")).toContainText("1 revisión");
    await expect(worldRow(page, "Genesis").getByRole("button", { name: "Papelera" })).toBeVisible();
  });

  test("un mundo importado no se puede restablecer; uno de plantilla sí", async ({ page }) => {
    await toWorlds(page);
    const seed = JSON.parse(
      readFileSync(new URL("../../../worlds/genesis.world.json", import.meta.url), "utf8"),
    ) as Record<string, unknown>;
    await page.getByLabel("Archivo .world para importar").setInputFiles({
      name: "suelto.world",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...seed, id: "suelto", name: "Suelto" })),
    });
    await worldRow(page, "Suelto").getByRole("button", { name: "JUGAR" }).click();
    await expect(page.getByText(/tick \d+/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Restablecer" })).toBeDisabled();
    await page.keyboard.press("Escape");

    await worldRow(page, "Circuito").getByRole("button", { name: "JUGAR" }).click();
    await expect(page.getByText(/tick \d+/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Restablecer" })).toBeEnabled();

    // Restablecer pide confirmación y deja el mundo sin guardar hasta que el jugador guarda.
    page.once("dialog", (d) => {
      expect(d.message()).toContain("versión original de Circuito");
      void d.accept();
    });
    await page.getByRole("button", { name: "Restablecer" }).click();
    await expect(page.getByRole("status")).toContainText("Versión original cargada");
    await expect(page.getByRole("button", { name: "Guardar •" })).toBeVisible();
  });
});

test.describe("SETTINGS", () => {
  test("los ajustes se guardan, se aplican al entrar en un mundo y se pueden restablecer", async ({
    page,
  }) => {
    await open(page);
    await option(mainMenu(page), "SETTINGS").click();
    const settings = page.getByRole("region", { name: "Ajustes" });
    await expect(settings.getByText("Pendiente: el universo todavía no tiene sonido.")).toBeVisible();
    await expect(settings.getByText("Cambiar las teclas: pendiente.")).toBeVisible();

    await settings.getByLabel("Renderizado").selectOption("webgl");
    await settings.getByLabel("Sombras dinámicas").selectOption("off");
    await settings.getByLabel("Cielo panorámico y niebla").uncheck();
    await settings.getByLabel("Resolución").selectOption("0.5");
    await settings.getByLabel("Mostrar FPS y tick de simulación").uncheck();
    await settings.getByRole("slider", { name: "Sensibilidad" }).fill("2");
    await settings.getByLabel("Invertir el eje vertical").check();
    await expect(settings.locator("output")).toHaveText("2.00×");

    await page.reload();
    await option(mainMenu(page), "SETTINGS").click();
    await expect(settings.getByLabel("Renderizado")).toHaveValue("webgl");
    await expect(settings.getByLabel("Sombras dinámicas")).toHaveValue("off");
    await expect(settings.getByLabel("Cielo panorámico y niebla")).not.toBeChecked();
    await expect(settings.getByLabel("Resolución")).toHaveValue("0.5");
    await expect(settings.getByLabel("Mostrar FPS y tick de simulación")).not.toBeChecked();
    await expect(settings.getByRole("slider", { name: "Sensibilidad" })).toHaveValue("2");
    await expect(settings.getByLabel("Invertir el eje vertical")).toBeChecked();

    // Sin estadísticas, la barra inferior del juego no muestra los FPS.
    await page.keyboard.press("Escape");
    await option(mainMenu(page), "PLAY").click();
    await option(playMenu(page), "MUNDOS LOCALES").click();
    await worldRow(page, "Genesis").getByRole("button", { name: "JUGAR" }).click();
    await expect(page.getByText("WASD / flechas", { exact: false })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
    await expect(page.getByText(/fps · tick/)).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await option(mainMenu(page), "SETTINGS").click();
    await settings.getByRole("button", { name: "Restablecer valores" }).click();
    await expect(settings.getByLabel("Renderizado")).toHaveValue("auto");
    await expect(settings.getByLabel("Sombras dinámicas")).toHaveValue("high");
    await expect(settings.getByLabel("Cielo panorámico y niebla")).toBeChecked();
    await expect(settings.getByLabel("Mostrar FPS y tick de simulación")).toBeChecked();
    await expect(settings.getByRole("slider", { name: "Sensibilidad" })).toHaveValue("1");
  });
});
