import { test, expect, _electron, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

test("La distribución arranca sin editor, servidor ni acceso a mundos", async () => {
  const data = await mkdtemp(join(tmpdir(), "universe-player-"));
  const cwd = resolve("../desktop");
  const packed = process.env.UNIVERSE_EXE;
  const app = await _electron.launch({
    executablePath: packed ?? createRequire(join(cwd, "package.json"))("electron"),
    cwd,
    args: [...(packed ? [] : ["."]), "--renderer=null", "--user-data-dir=" + data],
  });
  try {
    const page = await app.firstWindow();
    await expect(page.getByLabel("Personaje en tercera persona")).toHaveAttribute("data-motion", "idle", {
      timeout: 15000,
    });
    expect(await page.evaluate(() => "universeDesktop" in window)).toBe(false);
    expect(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.isAudioMuted()),
    ).toBe(true);
    expect(await readdir(data)).not.toContain("library");
  } finally {
    await app.close();
    await rm(data, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("El tablón del escritorio permite entrar con Steam, votar, copiar el prompt y abrir GitHub fuera", async () => {
  const data = await mkdtemp(join(tmpdir(), "universe-board-"));
  const cwd = resolve("../desktop");
  const packed = process.env.UNIVERSE_EXE;
  const app = await _electron.launch({
    executablePath: packed ?? createRequire(join(cwd, "package.json"))("electron"),
    cwd,
    args: [...(packed ? [] : ["."]), "--renderer=null", "--user-data-dir=" + data],
    env: { ...process.env, UNIVERSE_PLATFORM: "http://localhost:5181" },
  });
  try {
    const page = await app.firstWindow();
    await page.getByRole("button", { name: "Propuestas" }).click();
    const board = page.getByRole("dialog", { name: "Propuestas" });
    await board.getByRole("link", { name: "Entrar con el simulador de Steam" }).click();
    await expect(board.getByRole("button", { name: /Cerrar sesión/ })).toBeVisible({ timeout: 15000 });
    const rain = board.getByRole("article", { name: /Lluvia suave/ });
    await rain.getByRole("button", { name: "Votar" }).click();
    await expect(rain.getByRole("button", { name: "Retirar mi voto" })).toContainText("1");

    await app.evaluate(({ shell }) => {
      const opened: string[] = [];
      Object.assign(globalThis, { opened });
      shell.openExternal = async (url) => void opened.push(url);
    });
    await rain.getByText("Descripción completa").click();
    await rain.getByRole("link").click();
    await expect
      .poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened))
      .toEqual(["https://github.com/Juategi/beyond_universe/pull/1"]);

    const previous = await app.evaluate(({ clipboard }) => clipboard.readText());
    try {
      await board.getByRole("button", { name: "Crear la mía" }).click();
      await board.getByRole("button", { name: "Copiar el prompt" }).click();
      await expect(board.getByRole("status")).toContainText("Copiado");
      expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain("gh repo fork");
    } finally {
      // Es el portapapeles real del equipo.
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), previous);
    }
  } finally {
    await app.close();
    await rm(data, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("Regresión del taller. Electron guarda en disco y aloja una carrera con un segundo cliente web", async ({
  page,
}) => {
  const cwd = resolve("../desktop");
  const data = await mkdtemp(join(tmpdir(), "universe-e2e-"));
  const electron = createRequire(join(cwd, "package.json"))("electron");
  const app = await _electron.launch({
    executablePath: electron,
    cwd,
    args: ["dist/main.js", "--renderer=null", "--user-data-dir=" + data],
    env: { ...process.env, UNIVERSE_NODE: process.execPath, UNIVERSE_PLATFORM: "http://localhost:5180" },
  });
  const button = (p: Page, name: string | RegExp) => p.getByRole("button", { name });
  let host: Page | undefined;
  try {
    host = await app.firstWindow();
    host.on("pageerror", (err) => console.error(err.message));
    host.on("console", (msg) => {
      if (msg.type() === "error") console.error(msg.text().slice(0, 350));
    });
    host.setDefaultTimeout(12000);
    await button(host, /PLAY/).click();
    await button(host, /MUNDOS LOCALES/).click();
    await button(host, "Nuevo mundo").click();
    const form = host.getByRole("form", { name: "Nuevo mundo" });
    await form.getByLabel("Nombre").fill("Mi isla");
    await form.getByLabel("Plantilla").selectOption("circuito");
    await button(host, "Crear").click();
    const row = host.getByRole("listitem", { name: "Mi isla", exact: true });
    await expect(row).toContainText("1 revisión");
    const index = join(data, "library/worlds/mi-isla/index.json");
    const original = await readFile(index, "utf8");
    await host.reload();
    await button(host, /PLAY/).click();
    await button(host, /MUNDOS LOCALES/).click();
    await row.getByRole("button", { name: "JUGAR" }).click();
    await expect(host.getByText(/Prepárate|Anillo 1\/4/)).toBeVisible({ timeout: 15000 });
    await host.keyboard.press("Escape");
    await expect(row).toBeVisible();
    await host.keyboard.press("Escape");
    await button(host, /HOSTEAR PARTIDA/).click();
    await host.getByRole("combobox", { name: "Mundo" }).selectOption("mi-isla");
    await host.getByLabel("Jugadores").fill("2");
    await host.getByLabel("Contraseña de acceso").fill("prueba-local");
    await button(host, "Abrir sala").click();
    const url = await host.getByLabel("Dirección de la sala").inputValue();
    const code = await host.getByLabel("Código de invitación").inputValue();
    expect(Buffer.from(code.slice(2), "base64").toString()).toBe(url);
    const info = await (await fetch(url + "/info")).json();
    expect(info).toMatchObject({
      world: "mi-isla",
      auth: "none",
      visibility: "private",
      passwordProtected: true,
    });
    await button(host, "Entrar en mi partida").click();
    await page.goto("/?renderer=null");
    await button(page, /PLAY/).click();
    await button(page, /CONECTAR A SERVIDOR/).click();
    await page.getByLabel("Dirección o código").fill(code);
    await button(page, "Consultar servidor").click();
    await page.getByLabel("Contraseña de acceso").fill("prueba-local");
    await button(page, "Aceptar y entrar").click();
    for (const p of [host, page]) {
      await expect(p.getByText(/2\/2 jugadores/)).toBeVisible({ timeout: 15000 });
      await expect(p.getByText("Anillo 1/4")).toBeVisible({ timeout: 9000 });
    }
    await button(host, "Desconectar").click();
    await expect(page.getByText(/1\/2 jugadores/)).toBeVisible();
    await button(host, "Cerrar sala").click();
    await expect(button(host, "Abrir sala")).toBeEnabled({ timeout: 16000 });
    await expect(fetch(url + "/info")).rejects.toThrow();
    expect(await readFile(index, "utf8")).toBe(original);
    const copies = await readdir(join(data, "hosted"));
    expect(copies).toHaveLength(1);
    const db = new DatabaseSync(join(data, "hosted", copies[0]!, "mi-isla/world.sqlite"), { readOnly: true });
    try {
      expect(db.prepare("select count(*) as n from kv").get()!.n).toBeGreaterThanOrEqual(3);
    } finally {
      db.close();
    }
    await host.keyboard.press("Escape");
    await expect(button(host, /HOSTEAR PARTIDA/)).toBeVisible();
    await host.keyboard.press("Escape");
    await button(host, /COMMUNITY/).click();
    await host.getByRole("link", { name: "Entrar con el simulador" }).click();
    await expect(button(host, "Cerrar sesión")).toBeVisible({ timeout: 10000 });
    await button(host, "Cerrar sesión").click();
    await expect(host.getByRole("link", { name: "Entrar con el simulador" })).toBeVisible();
    // Al cerrar la ventana, la partida también debe guardar y soltar el puerto.
    await host.keyboard.press("Escape");
    await button(host, /PLAY/).click();
    await button(host, /HOSTEAR PARTIDA/).click();
    await host.getByRole("combobox", { name: "Mundo" }).selectOption("mi-isla");
    await button(host, "Abrir sala").click();
    const reopened = await host.getByLabel("Dirección de la sala").inputValue();
    await host.close();
    await expect
      .poll(
        async () =>
          fetch(reopened + "/info").then(
            () => true,
            () => false,
          ),
        { timeout: 16000 },
      )
      .toBe(false);
    expect(await readdir(join(data, "hosted"))).toEqual(copies);
    expect(await readFile(index, "utf8")).toBe(original);
  } catch (error) {
    if (host && !host.isClosed())
      console.error((await host.locator("body").innerText({ timeout: 2000 })).slice(-1000));
    throw error;
  } finally {
    await app.close();
    await rm(data, { recursive: true, force: true, maxRetries: 5 });
  }
});
