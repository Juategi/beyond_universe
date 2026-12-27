import { test, expect } from "@playwright/test";

test("Public circuit with two players, permissions, independent movement and removal once it turns private", async ({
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
      .toMatchObject([{ info: { name: "Playwright race", visibility: "public" } }]);
    await page.goto("/api/steam");
    await page.waitForURL(/community/);
    await page.goto("/?renderer=null");
    await other.goto("/api/e2e/second");
    for (const p of [page, other]) await p.getByRole("button", { name: /PLAY/ }).click();
    await page.getByRole("button", { name: /BROWSE SERVERS/ }).click();
    await page.getByText("Publish my server").click();
    await page.getByRole("button", { name: "Create server key" }).click();
    await expect(page.getByLabel("Server key")).toHaveValue(/^us_/);
    await page.getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByRole("button", { name: "Revoke" })).toHaveCount(0);
    await page.getByRole("button", { name: "View permissions" }).click();
    await other.getByRole("button", { name: /CONNECT TO SERVER/ }).click();
    await other.getByLabel("Address or code").fill("127.0.0.1:7781");
    await other.getByRole("button", { name: "Check server" }).click();
    for (const p of [page, other]) {
      await expect(p.getByText(/Steam simulator/)).toBeVisible();
      await expect(p.getByText(/world.write:any/)).toBeVisible();
      await expect(p.getByText(/checkpoint-race · 1.0.0/)).toBeVisible();
      await p.getByRole("button", { name: "Accept and join" }).click();
    }
    for (const p of [page, other]) {
      await expect(p.getByText(/2\/2 players/)).toBeVisible({ timeout: 15000 });
      await expect(p.getByText("Ring 1/4")).toBeVisible({ timeout: 9000 });
    }
    await expect(page.getByLabel("Admin command")).toHaveCount(0);
    await expect(other.getByLabel("Admin command")).toBeVisible();
    await other.getByLabel("Admin command").fill("players");
    await other.getByRole("button", { name: "Run" }).click();
    await expect(other.getByRole("status")).toContainText("76561198000000001");
    await page.keyboard.down("w");
    await expect(page.getByText("Ring 2/4")).toBeVisible({ timeout: 9000 });
    await page.keyboard.up("w");
    await expect(other.getByText("Ring 1/4")).toBeVisible();
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(other.getByText(/1\/2 players/)).toBeVisible();
    await other.getByRole("button", { name: "Disconnect" }).click();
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
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("There are no active public servers.")).toBeVisible();
  } finally {
    await other.close();
    await mode("stop");
  }
});
