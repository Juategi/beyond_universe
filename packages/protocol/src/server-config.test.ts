import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, serverConfigSchema, toPublicServerInfo } from "./index.js";

describe("serverConfigSchema", () => {
  it("aplica valores por defecto: privado, 16 jugadores, auth de plataforma", () => {
    const cfg = serverConfigSchema.parse({ name: "Mi mundo", universeVersion: "0.1.0" });
    expect(cfg.visibility).toBe("private");
    expect(cfg.maxPlayers).toBe(16);
    expect(cfg.auth).toBe("platform");
    expect(cfg.port).toBe(7777);
    expect(cfg.password).toBeNull();
  });

  it("rechaza capacidades fuera de rango", () => {
    expect(() => serverConfigSchema.parse({ name: "x", universeVersion: "0.1.0", maxPlayers: 0 })).toThrow();
  });

  it("no permite servidores públicos sin autenticación", () => {
    const result = serverConfigSchema.safeParse({
      name: "x",
      universeVersion: "0.1.0",
      visibility: "public",
      auth: "none",
    });
    expect(result.success).toBe(false);
  });
});

describe("toPublicServerInfo", () => {
  it("no expone contraseña ni listas de cuentas y marca plugins no oficiales", () => {
    const cfg = serverConfigSchema.parse({
      name: "Mundo de Ana",
      universeVersion: "0.1.0",
      password: "secreto",
      admins: ["acc_1"],
      plugins: { "jump-pads": "1.0.0", "mi-plugin": "0.0.1" },
    });
    const info = toPublicServerInfo(cfg, {
      online: 3,
      protocolVersion: PROTOCOL_VERSION,
      officialPlugins: new Set(["jump-pads"]),
    });
    expect(info.passwordProtected).toBe(true);
    expect(info.players).toEqual({ online: 3, max: 16 });
    expect(info.modified).toBe(true);
    expect(JSON.stringify(info)).not.toContain("secreto");
    expect(JSON.stringify(info)).not.toContain("acc_1");
  });
});
