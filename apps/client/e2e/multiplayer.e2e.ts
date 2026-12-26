import { test, expect } from "@playwright/test";

test("Circuito público con dos jugadores, permisos, movimiento independiente y retirada al hacerlo privado", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(90000);
  const other = await browser.newPage();
  const mode = async (value: string) => {
    const response = await request.post("/api/e2e/game/" + value, { headers: { "X-Universe": "1" } });
    expect(response.ok(), await response.text()).toBe(true);
    expect((await response.json()).docker).toBe(process.env.DOCKER_MULTIPLAYER === "1");
  };
  const directory = async () => await (await request.get("/api/servers")).json();
  try {
    await mode("public");
    await expect
      .poll(directory, { timeout: 25000 })
      .toMatchObject([{ info: { name: "Carrera de Playwright", visibility: "public" } }]);
    await page.goto("/api/steam");
    await page.waitForURL(/community/);
    await page.goto("/?renderer=null");
    await other.goto("/api/e2e/second");
    for (const p of [page, other]) await p.getByRole("button", { name: /PLAY/ }).click();
    await page.getByRole("button", { name: /EXPLORAR SERVIDORES/ }).click();
    await page.getByText("Publicar mi servidor").click();
    await page.getByRole("button", { name: "Crear clave de servidor" }).click();
    await expect(page.getByLabel("Clave del servidor")).toHaveValue(/^us_/);
    await page.getByRole("button", { name: "Revocar" }).click();
    await expect(page.getByRole("button", { name: "Revocar" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ver permisos" }).click();
    await other.getByRole("button", { name: /CONECTAR A SERVIDOR/ }).click();
    await other.getByLabel("Dirección o código").fill("127.0.0.1:7781");
    await other.getByRole("button", { name: "Consultar servidor" }).click();
    for (const p of [page, other]) {
      await expect(p.getByText(/Simulador de Steam/)).toBeVisible();
      await expect(p.getByText(/world.write:any/)).toBeVisible();
      await expect(p.getByText(/checkpoint-race · 1.0.0/)).toBeVisible();
      await p.getByRole("button", { name: "Aceptar y entrar" }).click();
    }
    for (const p of [page, other]) {
      await expect(p.getByText(/2\/2 jugadores/)).toBeVisible({ timeout: 15000 });
      await expect(p.getByText("Anillo 1/4")).toBeVisible({ timeout: 9000 });
    }
    await expect(page.getByLabel("Comando de administración")).toHaveCount(0);
    await expect(other.getByLabel("Comando de administración")).toBeVisible();
    await other.getByLabel("Comando de administración").fill("players");
    await other.getByRole("button", { name: "Ejecutar" }).click();
    await expect(other.getByRole("status")).toContainText("76561198000000001");
    await page.keyboard.down("w");
    await expect(page.getByText("Anillo 2/4")).toBeVisible({ timeout: 9000 });
    await page.keyboard.up("w");
    await expect(other.getByText("Anillo 1/4")).toBeVisible();
    await page.getByRole("button", { name: "Desconectar" }).click();
    await expect(other.getByText(/1\/2 jugadores/)).toBeVisible();
    await other.getByRole("button", { name: "Desconectar" }).click();
    await mode("private");
    await expect
      .poll(
        async () => {
          try {
            return (await (await request.get("http://127.0.0.1:7781/info")).json()).visibility;
          } catch {
            return null;
          }
        },
        { timeout: 20000 },
      )
      .toBe("private");
    await expect.poll(directory, { timeout: 10000 }).toEqual([]);
    await page.getByRole("button", { name: "Actualizar" }).click();
    await expect(page.getByText("No hay servidores públicos activos.")).toBeVisible();
  } finally {
    await other.close();
    await mode("stop");
  }
});
