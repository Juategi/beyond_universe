import { Client } from "@colyseus/sdk";
import { serverInfoSchema, seatSchema } from "@universe/protocol";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseServerConfig, ServerConfigError } from "./config.js";
import { startServer } from "./server.js";

const example = await readFile(new URL("../server.example.yaml", import.meta.url), "utf8");

describe("configuration", () => {
  it("the bundled example is valid", () => {
    const cfg = parseServerConfig(example);
    expect(cfg.visibility).toBe("private");
    expect(cfg.maxPlayers).toBe(16);
  });

  it("explains validation errors", () => {
    expect(() => parseServerConfig("name: x\nuniverseVersion: '0.1.0'\nmaxPlayers: -2")).toThrow(
      ServerConfigError,
    );
  });
});

describe("server", () => {
  it("admits guests with a password, enforces the player limit and allows kicking them", async () => {
    const cfg = { ...parseServerConfig(example), maxPlayers: 1, password: "among-friends" };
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
      expect((await join("wrong")).status).toBe(403);
      const seat = seatSchema.parse(await (await join(cfg.password)).json());
      const client = await new Client(base).consumeSeatReservation(seat);
      client.onMessage("state", () => {});
      expect((await join(cfg.password)).status).toBe(409);
      expect(await server.command("players")).toContain("P1 guest");
      const left = new Promise((resolve) => client.onLeave(resolve));
      await server.command("kick P1");
      await expect(left).resolves.toBe(4001);
    } finally {
      await server.close();
    }
  }, 15000);
  it("answers /health and /info without exposing the password", async () => {
    const cfg = parseServerConfig(`${example}\npassword: "supersecret"`.replace("password: null", ""));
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
      expect(infoText).not.toContain("supersecret");
    } finally {
      await server.close();
    }
  });
});
