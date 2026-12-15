import { describe, expect, it } from "vitest";
import { checkProposalPath } from "./index.js";

describe("checkProposalPath", () => {
  it("un sistema solo toca su propio plugin", () => {
    expect(
      checkProposalPath("system", "plugins/jump-pads/src/index.ts", { target: "jump-pads" }).allowed,
    ).toBe(true);
    expect(checkProposalPath("system", "plugins/otro/src/index.ts", { target: "jump-pads" }).allowed).toBe(
      false,
    );
    expect(checkProposalPath("system", "packages/engine/src/index.ts", { target: "jump-pads" }).allowed).toBe(
      false,
    );
  });

  it("el contenido solo toca assets y mundos", () => {
    expect(checkProposalPath("content", "plugins/arte/assets/a.glb", { target: "arte" }).allowed).toBe(true);
    expect(checkProposalPath("content", "worlds/isla.world.json", { target: "arte" }).allowed).toBe(true);
    expect(checkProposalPath("content", "plugins/arte/src/index.ts", { target: "arte" }).allowed).toBe(false);
  });

  it("un game mode solo toca gamemodes/<destino>", () => {
    expect(checkProposalPath("gamemode", "gamemodes/race/rules.ts", { target: "race" }).allowed).toBe(true);
    expect(checkProposalPath("gamemode", "plugins/race/rules.ts", { target: "race" }).allowed).toBe(false);
  });

  it("la arquitectura puede tocar packages y apps", () => {
    expect(checkProposalPath("architecture", "packages/engine/src/ecs.ts").allowed).toBe(true);
    expect(checkProposalPath("architecture", "AGENTS.md").allowed).toBe(false);
  });

  it("bloquea escapes de ruta y .git", () => {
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
