import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** Without a GPU: the engine uses NullEngine. */
const open = (page: Page) => page.goto("/?renderer=null");

const mainMenu = (page: Page) => page.getByRole("navigation", { name: "Main menu" });
const playMenu = (page: Page) => page.getByRole("navigation", { name: "Play" });
const option = (nav: ReturnType<Page["getByRole"]>, label: string) =>
  nav.locator("button", { hasText: label });
const worldRow = (page: Page, name: string) =>
  page.getByRole("list").first().getByRole("listitem", { name, exact: true });

async function toWorlds(page: Page) {
  await open(page);
  await option(mainMenu(page), "PLAY").click();
  await option(playMenu(page), "LOCAL WORLDS").click();
  await expect(page.getByRole("region", { name: "Local worlds" })).toBeVisible();
}

test.describe("main menu", () => {
  test("the four main sections are available", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { name: "UNIVERSE" })).toBeVisible();
    await expect(option(mainMenu(page), "PLAY")).toBeEnabled();
    await expect(option(mainMenu(page), "SETTINGS")).toBeEnabled();
    for (const label of ["COMMUNITY", "CONTRIBUTE"])
      await expect(option(mainMenu(page), label)).toBeEnabled();
  });

  test("PLAY: local worlds; connect to and browse servers; BACK and Esc go back", async ({ page }) => {
    await open(page);
    await option(mainMenu(page), "PLAY").click();
    await expect(page.getByLabel("You are here")).toHaveText("UNIVERSE / PLAY");
    await expect(option(playMenu(page), "LOCAL WORLDS")).toBeEnabled();
    await expect(playMenu(page).getByRole("button", { name: /HOST GAME/ })).toHaveCount(0);
    for (const label of ["CONNECT TO SERVER", "BROWSE SERVERS"]) {
      await expect(option(playMenu(page), label)).toBeEnabled();
    }
    await option(playMenu(page), "BACK").click();
    await expect(mainMenu(page)).toBeVisible();

    await option(mainMenu(page), "PLAY").click();
    await option(playMenu(page), "LOCAL WORLDS").click();
    await expect(page.getByLabel("You are here")).toHaveText("UNIVERSE / PLAY / LOCAL WORLDS");
    await page.keyboard.press("Escape");
    await expect(playMenu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mainMenu(page)).toBeVisible();
  });
});

test.describe("local worlds", () => {
  test("shows the unsaved seed worlds", async ({ page }) => {
    await toWorlds(page);
    for (const [name, mode] of [
      ["Genesis", "free mode"],
      ["Circuit", "checkpoint-race"],
    ] as const) {
      const row = worldRow(page, name);
      await expect(row).toContainText("original · not saved");
      await expect(row).toContainText(mode);
      // Nothing is saved, so there is nothing to move to the trash.
      await expect(row.getByRole("button", { name: "Trash" })).toHaveCount(0);
    }
  });

  test("create, rename, duplicate, trash, restore and delete; everything survives a reload", async ({
    page,
  }) => {
    await toWorlds(page);

    await page.getByRole("button", { name: "New world" }).click();
    const form = page.getByRole("form", { name: "New world" });
    await form.getByLabel("Name").fill("My island");
    await form.getByLabel("Template").selectOption("circuit");
    await form.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("status")).toContainText("World created: “My island” (my-island)");
    await expect(worldRow(page, "My island")).toContainText("1 revision");
    await expect(worldRow(page, "My island")).toContainText("checkpoint-race");

    // An empty name is not accepted.
    await page.getByRole("button", { name: "New world" }).click();
    await form.getByLabel("Name").fill("   ");
    await form.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("status")).toHaveText("The world needs a name.");
    await form.getByRole("button", { name: "Cancel" }).click();

    await worldRow(page, "My island").getByRole("button", { name: "Rename" }).click();
    await page.getByLabel("New name").fill("Renamed island");
    await page.getByRole("form", { name: "Rename" }).getByRole("button", { name: "Rename" }).click();
    await expect(worldRow(page, "Renamed island")).toContainText("2 revisions");

    await worldRow(page, "Renamed island").getByRole("button", { name: "Duplicate" }).click();
    await expect(page.getByLabel("Name of the copy")).toHaveValue("Renamed island (copy)");
    await page.getByRole("form", { name: "Duplicate" }).getByRole("button", { name: "Duplicate" }).click();
    await expect(worldRow(page, "Renamed island (copy)")).toContainText("1 revision");

    // The trash hides the world without deleting it.
    await worldRow(page, "Renamed island (copy)").getByRole("button", { name: "Trash" }).click();
    await expect(worldRow(page, "Renamed island (copy)")).toHaveCount(0);
    const trash = page.locator("details.trash");
    await trash.getByText("Trash (1)").click();
    const trashed = trash.getByRole("listitem", { name: "Renamed island (copy)" });
    await trashed.getByRole("button", { name: "Restore" }).click();
    await expect(worldRow(page, "Renamed island (copy)")).toBeVisible();
    await expect(trash).toHaveCount(0);

    // Delete forever asks for confirmation; canceling it does nothing.
    await worldRow(page, "Renamed island (copy)").getByRole("button", { name: "Trash" }).click();
    await trash.getByText("Trash (1)").click();
    page.once("dialog", (d) => void d.dismiss());
    await trashed.getByRole("button", { name: "Delete forever" }).click();
    await expect(trashed).toBeVisible();
    page.once("dialog", (d) => {
      expect(d.message()).toContain("cannot be undone");
      void d.accept();
    });
    await trashed.getByRole("button", { name: "Delete forever" }).click();
    await expect(page.getByRole("status")).toContainText("permanently deleted");
    await expect(trash).toHaveCount(0);

    await page.reload();
    await option(mainMenu(page), "PLAY").click();
    await option(playMenu(page), "LOCAL WORLDS").click();
    await expect(worldRow(page, "Renamed island")).toContainText("2 revisions");
    await expect(worldRow(page, "Renamed island (copy)")).toHaveCount(0);
  });

  test("imports a .world file as a new world and rejects files that are not worlds", async ({ page }) => {
    await toWorlds(page);
    const seed = JSON.parse(
      readFileSync(new URL("../../../worlds/genesis.world.json", import.meta.url), "utf8"),
    ) as Record<string, unknown>;
    const input = page.getByLabel(".world file to import");

    await input.setInputFiles({
      name: "distant.world",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...seed, id: "distant", name: "Distant world" })),
    });
    await expect(page.getByRole("status")).toHaveText("Imported “Distant world” as a new world.");
    await expect(worldRow(page, "Distant world")).toContainText("1 revision");

    await input.setInputFiles({
      name: "broken.world",
      mimeType: "application/json",
      buffer: Buffer.from("{broken"),
    });
    await expect(page.getByRole("status")).toContainText("is not a valid .world file");

    await input.setInputFiles({
      name: "other.world",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ hello: "world" })),
    });
    await expect(page.getByRole("status")).not.toContainText("Imported");
    await expect(page.getByRole("list").first().getByRole("listitem")).toHaveCount(3);
  });

  test("play a world, save it and go back to the list", async ({ page }) => {
    await toWorlds(page);
    await worldRow(page, "Genesis").getByRole("button", { name: "PLAY" }).click();
    await expect(page.getByText(/null · \d+ fps · tick \d+/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("GENESIS", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved · revision 1");
    await page.getByRole("button", { name: "ESC · MENU" }).click();

    await expect(worldRow(page, "Genesis")).toContainText("1 revision");
    await expect(worldRow(page, "Genesis").getByRole("button", { name: "Trash" })).toBeVisible();
  });

  test("an imported world cannot be reset; one from a template can", async ({ page }) => {
    await toWorlds(page);
    const seed = JSON.parse(
      readFileSync(new URL("../../../worlds/genesis.world.json", import.meta.url), "utf8"),
    ) as Record<string, unknown>;
    await page.getByLabel(".world file to import").setInputFiles({
      name: "standalone.world",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...seed, id: "standalone", name: "Standalone" })),
    });
    await worldRow(page, "Standalone").getByRole("button", { name: "PLAY" }).click();
    await expect(page.getByText(/tick \d+/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Reset" })).toBeDisabled();
    await page.keyboard.press("Escape");

    await worldRow(page, "Circuit").getByRole("button", { name: "PLAY" }).click();
    await expect(page.getByText(/tick \d+/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Reset" })).toBeEnabled();

    // Reset asks for confirmation and leaves the world unsaved until the player saves.
    page.once("dialog", (d) => {
      expect(d.message()).toContain("original version of Circuit");
      void d.accept();
    });
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByRole("status")).toContainText("Original version loaded");
    await expect(page.getByRole("button", { name: "Save •" })).toBeVisible();
  });
});

test.describe("SETTINGS", () => {
  test("settings are saved, apply when entering a world and can be restored", async ({ page }) => {
    await open(page);
    await option(mainMenu(page), "SETTINGS").click();
    const settings = page.getByRole("region", { name: "Settings" });
    await expect(settings.getByText("Pending: the universe has no sound yet.")).toBeVisible();
    await expect(settings.getByText("Changing the keys: pending.")).toBeVisible();

    await settings.getByLabel("Rendering").selectOption("webgl");
    await settings.getByLabel("Dynamic shadows").selectOption("off");
    await settings.getByLabel("Panoramic sky and fog").uncheck();
    await settings.getByLabel("Resolution").selectOption("0.5");
    await settings.getByLabel("Show FPS and simulation tick").uncheck();
    await settings.getByRole("slider", { name: "Sensitivity" }).fill("2");
    await settings.getByLabel("Invert vertical axis").check();
    await expect(settings.locator("output")).toHaveText("2.00×");

    await page.reload();
    await option(mainMenu(page), "SETTINGS").click();
    await expect(settings.getByLabel("Rendering")).toHaveValue("webgl");
    await expect(settings.getByLabel("Dynamic shadows")).toHaveValue("off");
    await expect(settings.getByLabel("Panoramic sky and fog")).not.toBeChecked();
    await expect(settings.getByLabel("Resolution")).toHaveValue("0.5");
    await expect(settings.getByLabel("Show FPS and simulation tick")).not.toBeChecked();
    await expect(settings.getByRole("slider", { name: "Sensitivity" })).toHaveValue("2");
    await expect(settings.getByLabel("Invert vertical axis")).toBeChecked();

    // With stats off, the game's bottom bar does not show the FPS.
    await page.keyboard.press("Escape");
    await option(mainMenu(page), "PLAY").click();
    await option(playMenu(page), "LOCAL WORLDS").click();
    await worldRow(page, "Genesis").getByRole("button", { name: "PLAY" }).click();
    await expect(page.getByText("WASD / arrows", { exact: false })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
    await expect(page.getByText(/fps · tick/)).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await option(mainMenu(page), "SETTINGS").click();
    await settings.getByRole("button", { name: "Restore defaults" }).click();
    await expect(settings.getByLabel("Rendering")).toHaveValue("auto");
    await expect(settings.getByLabel("Dynamic shadows")).toHaveValue("high");
    await expect(settings.getByLabel("Panoramic sky and fog")).toBeChecked();
    await expect(settings.getByLabel("Show FPS and simulation tick")).toBeChecked();
    await expect(settings.getByRole("slider", { name: "Sensitivity" })).toHaveValue("1");
  });
});
