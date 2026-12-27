import { expect, test, type Page } from "@playwright/test";

const game = "http://localhost:5181/?renderer=null";
const player = (page: Page) => page.getByLabel("Third-person character");
async function enter(page: Page) {
  await page.goto(game);
  await expect(player(page)).toHaveAttribute("data-motion", "idle", { timeout: 15000 });
}

async function openBoard(page: Page) {
  await enter(page);
  await page.keyboard.press("p");
  const board = page.getByRole("dialog", { name: "Proposals" });
  return {
    board,
    jump: board.getByRole("article", { name: /Double jump/ }),
    rain: board.getByRole("article", { name: /Gentle rain/ }),
  };
}

test("reads the board without signing in and changes the order", async ({ page }) => {
  const { board, jump, rain } = await openBoard(page);
  await expect(board.getByRole("heading", { level: 3 })).toHaveText([
    "Double jump when you press Space in midair",
    "Gentle rain that wets the ground every few minutes",
  ]);
  await expect(jump).toContainText("Checks failed");
  await expect(jump).toContainText("Changed after 1 vote");
  await expect(jump).toContainText("<b>Without</b> changing"); // other people's text is not interpreted
  await expect(jump.getByRole("button", { name: "Vote", exact: true })).toBeDisabled();
  await rain.getByText("Full description").click();
  await expect(rain.getByRole("heading", { name: "How to try it" })).toBeVisible();
  await expect(rain.getByRole("link")).toHaveAttribute(
    "href",
    "https://github.com/Juategi/beyond_universe/pull/1",
  );
  await board.getByRole("button", { name: "Most recent" }).click();
  await expect(board.getByRole("heading", { level: 3 }).first()).toContainText("Gentle rain");
});

test("signs in with Steam, and casts and withdraws one vote per proposal", async ({ page }) => {
  const { board, jump, rain } = await openBoard(page);
  await board.getByRole("link", { name: "Sign in with the Steam simulator" }).click();
  await expect(board.getByRole("button", { name: /Sign out/ })).toBeVisible();
  expect(page.url()).not.toContain("community");
  await rain.getByRole("button", { name: "Vote", exact: true }).click();
  await expect(rain.getByRole("button", { name: "Withdraw my vote" })).toContainText("1");
  await jump.getByRole("button", { name: "Vote", exact: true }).click();
  await expect(jump.getByRole("button", { name: "Withdraw my vote" })).toContainText("3");
  await page.reload();
  await page.getByRole("button", { name: "Proposals" }).click();
  await jump.getByRole("button", { name: "Withdraw my vote" }).click();
  await expect(jump.getByRole("button", { name: "Vote", exact: true })).toContainText("2");
  await board.getByRole("button", { name: /Sign out/ }).click();
  await expect(rain.getByRole("button", { name: "Vote", exact: true })).toBeDisabled();
});

test("copies the prompt with the idea and gives control back to the character", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:5181" });
  await enter(page);
  await page.keyboard.down("w");
  await expect(player(page)).toHaveAttribute("data-motion", "walk");
  await page.keyboard.press("p");
  const board = page.getByRole("dialog", { name: "Proposals" });
  await board.getByRole("button", { name: "Create mine" }).click();
  await page.keyboard.up("w");
  await expect(player(page)).toHaveAttribute("data-motion", "idle");
  await board.getByLabel("What would you like to change?").pressSequentially("A higher wasd p jump");
  await expect(player(page)).toHaveAttribute("data-motion", "idle");
  await board.getByRole("button", { name: "Copy the prompt" }).click();
  await expect(board.getByRole("status")).toContainText("Copied");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("A higher wasd p jump");
  expect(text).toContain("gh repo fork Juategi/beyond_universe --clone");
  await page.keyboard.press("Escape");
  await expect(board).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(player(page)).toHaveAttribute("data-motion", "air");
  await expect(board).toHaveCount(0);
});

test("without the platform it reads the proposals from GitHub, and without a network it offers the link", async ({
  page,
}) => {
  await page.route("**/api/pulls", (r) => r.fulfill({ status: 502, body: "" }));
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: r.request().url().includes("/actions/")
        ? { workflow_runs: [] }
        : [
            {
              number: 8,
              title: "Footprints that stay on the ground",
              body: "## In a few words\nWalking leaves footprints that fade on their own.",
              created_at: "2026-12-26T10:00:00Z",
              user: { login: "leo" },
              head: { sha: "c" },
            },
          ],
    }),
  );
  await enter(page);
  await page.getByRole("button", { name: "Proposals" }).click();
  const board = page.getByRole("dialog", { name: "Proposals" });
  await expect(board.getByRole("article")).toContainText("Walking leaves footprints that fade on their own.");
  await expect(board).toContainText("Voting is not available");
  await expect(board.getByRole("button", { name: "Vote", exact: true })).toHaveCount(1); // only the tab

  await page.unroute("https://api.github.com/**");
  await page.route("https://api.github.com/**", (r) => r.abort());
  await enter(page);
  await page.keyboard.press("p");
  await expect(board.getByRole("alert").getByRole("link")).toHaveAttribute(
    "href",
    "https://github.com/Juategi/beyond_universe/pulls",
  );
});
