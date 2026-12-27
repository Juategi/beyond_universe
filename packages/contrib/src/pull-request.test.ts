import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { reviewPull, SECTIONS } from "../bin/pull-request.mjs";

const title = "Gentle rain that darkens the ground as it starts to fall";
const body = `## In a few words

Every few minutes it rains for a while and the ground looks wet.

## What changes in the game

You can see raindrops around the character.

## How to try it

Open the game and wait a minute.
`;

describe("Pull request text", () => {
  it("accepts a proposal that can be understood from the board", () => {
    expect(reviewPull({ title, body })).toEqual([]);
    expect(reviewPull({ title, body: body.replaceAll("\n", "\r\n") })).toEqual([]);
  });
  it.each([
    "feat: rain on the ground of the world",
    "fix(engine)!: correct the rain",
    "Rain",
    "x ".repeat(60),
  ])("rejects the title “%s”", (bad) => expect(reviewPull({ title: bad, body })).not.toEqual([]));
  it("requires filled-in sections and a short summary", () => {
    expect(reviewPull({ title, body: null })).toHaveLength(SECTIONS.length);
    expect(
      reviewPull({ title, body: body.replace("Open the game and wait a minute.", "<!-- steps -->") }),
    ).toEqual(["The “## How to try it” section is not filled in."]);
    expect(reviewPull({ title, body: body.replace("Every few", "Every few ".repeat(40)) })[0]).toContain(
      "280",
    );
  });
  it("the template includes every section and does not pass until filled in", async () => {
    const template = await readFile(
      new URL("../../../.github/pull_request_template.md", import.meta.url),
      "utf8",
    );
    for (const heading of SECTIONS) expect(template).toContain("## " + heading);
    expect(reviewPull({ title, body: template })).toHaveLength(SECTIONS.length);
  });
});
