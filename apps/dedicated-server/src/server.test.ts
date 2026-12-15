import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseServerConfig, ServerConfigError } from "./config.js";
import { startServer } from "./server.js";

const example = await readFile(new URL("../server.example.yaml", import.meta.url), "utf8");

describe("configuración", () => {
  it("el ejemplo incluido es válido", () => {
    const cfg = parseServerConfig(example);
    expect(cfg.visibility).toBe("private");
    expect(cfg.maxPlayers).toBe(16);
  });

  it("explica los errores de validación", () => {
    expect(() => parseServerConfig("name: x\nuniverseVersion: '0.1.0'\nmaxPlayers: -2")).toThrow(
      ServerConfigError,
    );
  });
});

describe("servidor", () => {
  it("responde /health e /info sin exponer la contraseña", async () => {
    const cfg = parseServerConfig(`${example}\npassword: "supersecreto"`.replace("password: null", ""));
    const server = await startServer(cfg, { port: 0 });
    try {
      const base = `http://127.0.0.1:${server.port}`;
      const health = await fetch(`${base}/health`).then((r) => r.json());
      expect(health).toMatchObject({ status: "ok", service: "dedicated-server" });

      const infoText = await fetch(`${base}/info`).then((r) => r.text());
      expect(JSON.parse(infoText)).toMatchObject({
        passwordProtected: true,
        players: { online: 0, max: 16 },
      });
      expect(infoText).not.toContain("supersecreto");
    } finally {
      await server.close();
    }
  });
});
