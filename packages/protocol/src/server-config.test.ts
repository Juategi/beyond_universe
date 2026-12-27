import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, serverConfigSchema, toPublicServerInfo } from "./index.js";

describe("serverConfigSchema", () => {
  it("applies defaults: private, 16 players, Steam identity", () => {
    const cfg = serverConfigSchema.parse({ name: "My world", universeVersion: "0.1.0" });
    expect(cfg.visibility).toBe("private");
    expect(cfg.maxPlayers).toBe(16);
    expect(cfg.auth).toBe("steam");
    expect(cfg.port).toBe(7777);
    expect(cfg.password).toBeNull();
  });

  it("rejects out-of-range player capacities", () => {
    expect(() => serverConfigSchema.parse({ name: "x", universeVersion: "0.1.0", maxPlayers: 0 })).toThrow();
  });

  it("does not allow public servers without authentication", () => {
    const result = serverConfigSchema.safeParse({
      name: "x",
      universeVersion: "0.1.0",
      visibility: "public",
      auth: "none",
    });
    expect(result.success).toBe(false);
  });

  it("only accepts Steam accounts: admins and whitelist are SteamID64", () => {
    const base = { name: "x", universeVersion: "0.1.0" };
    expect(serverConfigSchema.safeParse({ ...base, admins: ["76561198000000001"] }).success).toBe(true);
    expect(serverConfigSchema.safeParse({ ...base, admins: ["acc_1"] }).success).toBe(false);
    expect(serverConfigSchema.safeParse({ ...base, whitelist: ["ana@example.com"] }).success).toBe(false);
    expect(serverConfigSchema.safeParse({ ...base, auth: "platform" }).success).toBe(false);
  });

  it("without identity (auth: none) there can be no admins or whitelist", () => {
    const result = serverConfigSchema.safeParse({
      name: "x",
      universeVersion: "0.1.0",
      auth: "none",
      admins: ["76561198000000001"],
    });
    expect(result.success).toBe(false);
  });
});

describe("toPublicServerInfo", () => {
  it("does not expose the password or account lists and flags unofficial plugins", () => {
    const cfg = serverConfigSchema.parse({
      name: "Ana's world",
      universeVersion: "0.1.0",
      password: "secret",
      admins: ["76561198000000001"],
      plugins: { "jump-pads": "1.0.0", "my-plugin": "0.0.1" },
    });
    const info = toPublicServerInfo(cfg, {
      online: 3,
      protocolVersion: PROTOCOL_VERSION,
      officialPlugins: new Set(["jump-pads"]),
    });
    expect(info.passwordProtected).toBe(true);
    expect(info.players).toEqual({ online: 3, max: 16 });
    expect(info.modified).toBe(true);
    expect(JSON.stringify(info)).not.toContain("secret");
    expect(JSON.stringify(info)).not.toContain("76561198000000001");
  });
});
