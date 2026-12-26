import { chromium, expect } from "@playwright/test";
import { servePackage } from "./preview.mjs";

export async function checkPackage(file, key, target) {
  const player = await servePackage(file, key);
  const server = await servePackage(file, key, { workshop: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => console.error(error));
    await page.goto(player.url + "/?renderer=null");
    await expect(page.getByLabel("Personaje en tercera persona")).toHaveAttribute("data-motion", "idle", {
      timeout: 15000,
    });
    await page.goto(server.url + "/?renderer=null");
    await page.getByRole("button", { name: /PLAY/ }).click();
    await page.getByRole("button", { name: /MUNDOS LOCALES/ }).click();
    await page
      .getByRole("listitem", { name: "Genesis", exact: true })
      .getByRole("button", { name: "JUGAR" })
      .click();
    await page.getByRole("button", { name: /^Plugins/ }).click();
    const row = page.getByRole("listitem").filter({ hasText: target });
    if (target !== "jump-pads") {
      await row.getByRole("button", { name: "Usar en este mundo" }).click();
      await page.getByRole("button", { name: /^Plugins/ }).click();
    }
    await expect(row.getByText("activo", { exact: true })).toBeVisible({ timeout: 10000 });
  } finally {
    await browser.close();
    player.close();
    server.close();
  }
}
