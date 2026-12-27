import { describe, expect, it } from "vitest";
import { checkProposalPath } from "./index.js";

describe("checkProposalPath", () => {
  it("a system only touches its own plugin", () => {
    expect(
      checkProposalPath("system", "plugins/jump-pads/src/index.ts", { target: "jump-pads" }).allowed,
    ).toBe(true);
    expect(checkProposalPath("system", "plugins/other/src/index.ts", { target: "jump-pads" }).allowed).toBe(
      false,
    );
    expect(checkProposalPath("system", "packages/engine/src/index.ts", { target: "jump-pads" }).allowed).toBe(
      false,
    );
  });

  it("content only touches assets and worlds", () => {
    expect(checkProposalPath("content", "plugins/art/assets/a.glb", { target: "art" }).allowed).toBe(true);
    expect(checkProposalPath("content", "worlds/island.world.json", { target: "art" }).allowed).toBe(true);
    expect(checkProposalPath("content", "plugins/art/src/index.ts", { target: "art" }).allowed).toBe(false);
  });

  it("a game mode only touches gamemodes/<target>", () => {
    expect(checkProposalPath("gamemode", "gamemodes/race/rules.ts", { target: "race" }).allowed).toBe(true);
    expect(checkProposalPath("gamemode", "plugins/race/rules.ts", { target: "race" }).allowed).toBe(false);
  });

  it("architecture can touch packages and apps", () => {
    expect(checkProposalPath("architecture", "packages/engine/src/ecs.ts").allowed).toBe(true);
    expect(checkProposalPath("architecture", "AGENTS.md").allowed).toBe(false);
  });

  it("blocks path escapes and .git", () => {
    expect(
      checkProposalPath("system", "plugins/jump-pads/../../packages/x.ts", { target: "jump-pads" }).allowed,
    ).toBe(false);
    expect(checkProposalPath("system", "/etc/passwd", { target: "jump-pads" }).allowed).toBe(false);
    expect(
      checkProposalPath("system", "plugins/jump-pads/.git/config", { target: "jump-pads" }).allowed,
    ).toBe(false);
    expect(checkProposalPath("system", "plugins\\jump-pads\\x.ts", { target: "jump-pads" }).allowed).toBe(
      false,
    );
  });
});
