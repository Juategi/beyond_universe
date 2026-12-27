import { test, expect, _electron, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

test("The distribution starts without an editor, a server or access to worlds", async () => {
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
    await expect(page.getByLabel("Third-person character")).toHaveAttribute("data-motion", "idle", {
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

test("The desktop board lets you sign in with Steam, vote, copy the prompt and open GitHub outside", async () => {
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
    await page.getByRole("button", { name: "Proposals" }).click();
    const board = page.getByRole("dialog", { name: "Proposals" });
    await board.getByRole("link", { name: "Sign in with the Steam simulator" }).click();
    await expect(board.getByRole("button", { name: /Sign out/ })).toBeVisible({ timeout: 15000 });
    const rain = board.getByRole("article", { name: /Gentle rain/ });
    await rain.getByRole("button", { name: "Vote", exact: true }).click();
    await expect(rain.getByRole("button", { name: "Withdraw my vote" })).toContainText("1");

    await app.evaluate(({ shell }) => {
      const opened: string[] = [];
      Object.assign(globalThis, { opened });
      shell.openExternal = async (url) => void opened.push(url);
    });
    await rain.getByText("Full description").click();
    await rain.getByRole("link").click();
    await expect
      .poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened))
      .toEqual(["https://github.com/Juategi/beyond_universe/pull/1"]);

    const previous = await app.evaluate(({ clipboard }) => clipboard.readText());
    try {
      await board.getByRole("button", { name: "Create mine" }).click();
      await board.getByRole("button", { name: "Copy the prompt" }).click();
      await expect(board.getByRole("status")).toContainText("Copied");
      expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain("gh repo fork");
    } finally {
      // This is the computer's real clipboard.
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), previous);
    }
  } finally {
    await app.close();
    await rm(data, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("Workshop regression. Electron saves to disk and hosts a race with a second web client", async ({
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
    await button(host, /LOCAL WORLDS/).click();
    await button(host, "New world").click();
    const form = host.getByRole("form", { name: "New world" });
    await form.getByLabel("Name").fill("My island");
    await form.getByLabel("Template").selectOption("circuit");
    await button(host, "Create").click();
    const row = host.getByRole("listitem", { name: "My island", exact: true });
    await expect(row).toContainText("1 revision");
    const index = join(data, "library/worlds/my-island/index.json");
    const original = await readFile(index, "utf8");
    await host.reload();
    await button(host, /PLAY/).click();
    await button(host, /LOCAL WORLDS/).click();
    await row.getByRole("button", { name: "PLAY" }).click();
    await expect(host.getByText(/Get ready|Ring 1\/4/)).toBeVisible({ timeout: 15000 });
    await host.keyboard.press("Escape");
    await expect(row).toBeVisible();
    await host.keyboard.press("Escape");
    await button(host, /HOST GAME/).click();
    await host.getByRole("combobox", { name: "World" }).selectOption("my-island");
    await host.getByLabel("Players").fill("2");
    await host.getByLabel("Access password").fill("local-test");
    await button(host, "Open room").click();
    const url = await host.getByLabel("Room address").inputValue();
    const code = await host.getByLabel("Invite code").inputValue();
    expect(Buffer.from(code.slice(2), "base64").toString()).toBe(url);
    const info = await (await fetch(url + "/info")).json();
    expect(info).toMatchObject({
      world: "my-island",
      auth: "none",
      visibility: "private",
      passwordProtected: true,
    });
    await button(host, "Join my game").click();
    await page.goto("/?renderer=null");
    await button(page, /PLAY/).click();
    await button(page, /CONNECT TO SERVER/).click();
    await page.getByLabel("Address or code").fill(code);
    await button(page, "Check server").click();
    await page.getByLabel("Access password").fill("local-test");
    await button(page, "Accept and join").click();
    for (const p of [host, page]) {
      await expect(p.getByText(/2\/2 players/)).toBeVisible({ timeout: 15000 });
      await expect(p.getByText("Ring 1/4")).toBeVisible({ timeout: 9000 });
    }
    await button(host, "Disconnect").click();
    await expect(page.getByText(/1\/2 players/)).toBeVisible();
    await button(host, "Close room").click();
    await expect(button(host, "Open room")).toBeEnabled({ timeout: 16000 });
    await expect(fetch(url + "/info")).rejects.toThrow();
    expect(await readFile(index, "utf8")).toBe(original);
    const copies = await readdir(join(data, "hosted"));
    expect(copies).toHaveLength(1);
    const db = new DatabaseSync(join(data, "hosted", copies[0]!, "my-island/world.sqlite"), {
      readOnly: true,
    });
    try {
      expect(db.prepare("select count(*) as n from kv").get()!.n).toBeGreaterThanOrEqual(3);
    } finally {
      db.close();
    }
    await host.keyboard.press("Escape");
    await expect(button(host, /HOST GAME/)).toBeVisible();
    await host.keyboard.press("Escape");
    await button(host, /COMMUNITY/).click();
    await host.getByRole("link", { name: "Sign in with the simulator" }).click();
    await expect(button(host, "Sign out")).toBeVisible({ timeout: 10000 });
    await button(host, "Sign out").click();
    await expect(host.getByRole("link", { name: "Sign in with the simulator" })).toBeVisible();
    // Closing the window must also save the game and release the port.
    await host.keyboard.press("Escape");
    await button(host, /PLAY/).click();
    await button(host, /HOST GAME/).click();
    await host.getByRole("combobox", { name: "World" }).selectOption("my-island");
    await button(host, "Open room").click();
    const reopened = await host.getByLabel("Room address").inputValue();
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
