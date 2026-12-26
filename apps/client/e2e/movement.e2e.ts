import { expect, test } from "@playwright/test";

test("solo aparecen el personaje y el acceso a las propuestas, sin menús, editor ni peticiones", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  await page.goto("http://localhost:5181/?renderer=null");
  const player = page.getByLabel("Personaje en tercera persona");
  await expect(player).toHaveAttribute("data-motion", "idle", { timeout: 15000 });
  for (const key of ["Tab", "Escape", "1", "2", "3"]) await page.keyboard.press(key);
  await expect(page.getByRole("button")).toHaveCount(1);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.locator("audio,video,dialog")).toHaveCount(0);
  await expect(page.locator("body")).toHaveText("Propuestas P");
  await page.keyboard.down("ArrowUp");
  await expect(player).toHaveAttribute("data-motion", "walk");
  await page.keyboard.down("Shift");
  await expect(player).toHaveAttribute("data-motion", "run");
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("Shift");
  await expect(player).toHaveAttribute("data-motion", "idle");
  await page.keyboard.press("Space");
  await expect(player).toHaveAttribute("data-motion", "air");
  await expect(player).toHaveAttribute("data-motion", "idle");
  expect(
    requests.some((url) =>
      /\/api\/|github|Proposals|plugin-guest|GameScreen|WorldsScreen|\.world\.json/.test(url),
    ),
  ).toBe(false);
});
