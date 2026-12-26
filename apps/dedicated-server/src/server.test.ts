import { Client } from "@colyseus/sdk";
import { serverInfoSchema, seatSchema } from "@universe/protocol";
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
  it("admite invitados con contraseña, aplica el aforo y permite expulsarlos", async () => {
    const cfg = { ...parseServerConfig(example), maxPlayers: 1, password: "entre-amigos" };
    const server = await startServer(cfg, { port: 0, bind: "127.0.0.1" });
    try {
      const base = "http://127.0.0.1:" + server.port;
      const { instance, protocolVersion } = serverInfoSchema.parse(
        await (await fetch(base + "/info")).json(),
      );
      const join = (password: string) =>
        fetch(base + "/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ instance, protocolVersion, password }),
        });
      expect((await join("incorrecta")).status).toBe(403);
      const seat = seatSchema.parse(await (await join(cfg.password)).json());
      const client = await new Client(base).consumeSeatReservation(seat);
      client.onMessage("state", () => {});
      expect((await join(cfg.password)).status).toBe(409);
      expect(await server.command("players")).toContain("P1 invitado");
      const left = new Promise((resolve) => client.onLeave(resolve));
      await server.command("kick P1");
      await expect(left).resolves.toBe(4001);
    } finally {
      await server.close();
    }
  }, 15000);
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
