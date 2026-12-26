import { expect, test, type Page } from "@playwright/test";

const game = "http://localhost:5181/?renderer=null";
const player = (page: Page) => page.getByLabel("Personaje en tercera persona");
async function enter(page: Page) {
  await page.goto(game);
  await expect(player(page)).toHaveAttribute("data-motion", "idle", { timeout: 15000 });
}

async function openBoard(page: Page) {
  await enter(page);
  await page.keyboard.press("p");
  const board = page.getByRole("dialog", { name: "Propuestas" });
  return {
    board,
    jump: board.getByRole("article", { name: /Doble salto/ }),
    rain: board.getByRole("article", { name: /Lluvia suave/ }),
  };
}

test("se lee el tablón sin iniciar sesión y se cambia el orden", async ({ page }) => {
  const { board, jump, rain } = await openBoard(page);
  await expect(board.getByRole("heading", { level: 3 })).toHaveText([
    "Doble salto al pulsar Espacio en el aire",
    "Lluvia suave que moja el suelo cada pocos minutos",
  ]);
  await expect(jump).toContainText("Pruebas fallidas");
  await expect(jump).toContainText("Ha cambiado después de 1 voto");
  await expect(jump).toContainText("<b>Sin</b> cambiar"); // el texto ajeno no se interpreta
  await expect(jump.getByRole("button", { name: "Votar" })).toBeDisabled();
  await rain.getByText("Descripción completa").click();
  await expect(rain.getByRole("heading", { name: "Cómo probarlo" })).toBeVisible();
  await expect(rain.getByRole("link")).toHaveAttribute(
    "href",
    "https://github.com/Juategi/beyond_universe/pull/1",
  );
  await board.getByRole("button", { name: "Más recientes" }).click();
  await expect(board.getByRole("heading", { level: 3 }).first()).toContainText("Lluvia");
});

test("se entra con Steam y se da y retira un voto por propuesta", async ({ page }) => {
  const { board, jump, rain } = await openBoard(page);
  await board.getByRole("link", { name: "Entrar con el simulador de Steam" }).click();
  await expect(board.getByRole("button", { name: /Cerrar sesión/ })).toBeVisible();
  expect(page.url()).not.toContain("community");
  await rain.getByRole("button", { name: "Votar" }).click();
  await expect(rain.getByRole("button", { name: "Retirar mi voto" })).toContainText("1");
  await jump.getByRole("button", { name: "Votar" }).click();
  await expect(jump.getByRole("button", { name: "Retirar mi voto" })).toContainText("3");
  await page.reload();
  await page.getByRole("button", { name: "Propuestas" }).click();
  await jump.getByRole("button", { name: "Retirar mi voto" }).click();
  await expect(jump.getByRole("button", { name: "Votar" })).toContainText("2");
  await board.getByRole("button", { name: /Cerrar sesión/ }).click();
  await expect(rain.getByRole("button", { name: "Votar" })).toBeDisabled();
});

test("copia el prompt con la idea y devuelve el control al personaje", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:5181" });
  await enter(page);
  await page.keyboard.down("w");
  await expect(player(page)).toHaveAttribute("data-motion", "walk");
  await page.keyboard.press("p");
  const board = page.getByRole("dialog", { name: "Propuestas" });
  await board.getByRole("button", { name: "Crear la mía" }).click();
  await page.keyboard.up("w");
  await expect(player(page)).toHaveAttribute("data-motion", "idle");
  await board.getByLabel("¿Qué te gustaría cambiar?").pressSequentially("Un salto wasd p más alto");
  await expect(player(page)).toHaveAttribute("data-motion", "idle");
  await board.getByRole("button", { name: "Copiar el prompt" }).click();
  await expect(board.getByRole("status")).toContainText("Copiado");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Un salto wasd p más alto");
  expect(text).toContain("gh repo fork Juategi/beyond_universe --clone");
  await page.keyboard.press("Escape");
  await expect(board).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(player(page)).toHaveAttribute("data-motion", "air");
  await expect(board).toHaveCount(0);
});

test("sin plataforma se leen las propuestas de GitHub, y sin red se ofrece el enlace", async ({ page }) => {
  await page.route("**/api/pulls", (r) => r.fulfill({ status: 502, body: "" }));
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: r.request().url().includes("/actions/")
        ? { workflow_runs: [] }
        : [
            {
              number: 8,
              title: "Huellas que se quedan en el suelo",
              body: "## En pocas palabras\nAl andar dejas huellas que se borran solas.",
              created_at: "2026-12-26T10:00:00Z",
              user: { login: "leo" },
              head: { sha: "c" },
            },
          ],
    }),
  );
  await enter(page);
  await page.getByRole("button", { name: "Propuestas" }).click();
  const board = page.getByRole("dialog", { name: "Propuestas" });
  await expect(board.getByRole("article")).toContainText("Al andar dejas huellas que se borran solas.");
  await expect(board).toContainText("La votación no está disponible");
  await expect(board.getByRole("button", { name: "Votar", exact: true })).toHaveCount(1); // solo la pestaña

  await page.unroute("https://api.github.com/**");
  await page.route("https://api.github.com/**", (r) => r.abort());
  await enter(page);
  await page.keyboard.press("p");
  await expect(board.getByRole("alert").getByRole("link")).toHaveAttribute(
    "href",
    "https://github.com/Juategi/beyond_universe/pulls",
  );
});
