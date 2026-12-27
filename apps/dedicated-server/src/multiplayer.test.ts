import { generateKeyPairSync, sign, randomUUID } from "node:crypto";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { PROTOCOL_VERSION, serverConfigSchema } from "@universe/protocol";
import { PluginHost } from "@universe/plugin-runtime";
import { pluginManifestSchema } from "@universe/plugin-sdk";
import { authorize, verifyIdentity } from "./access.js";
import { catalog, seed } from "./game.js";
import { Storage } from "./storage.js";
import { createIsolate } from "./sandbox.js";

const address = "https://games.example",
  id = "76561198000000001",
  instance = randomUUID();
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const key = publicKey.export({ format: "pem", type: "spki" }).toString();
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const iat = Math.floor(Date.now() / 1000);
const input =
  encode({ alg: "EdDSA", typ: "JWT" }) +
  "." +
  encode({ iss: "universe", aud: "universe-server", server: address, sub: id, iat, exp: iat + 300 });
const token = input + "." + sign(null, Buffer.from(input), privateKey).toString("base64url");
const cfg = serverConfigSchema.parse({ name: "Test", universeVersion: "0.1.0", password: "secret" });
it("verifies signature, address and expiry offline", () => {
  expect(verifyIdentity(token, key, address)).toBe(id);
  expect(() => verifyIdentity(token, key, address + "2")).toThrow();
  expect(() => verifyIdentity(token, key, address, (iat + 300) * 1000)).toThrow();
  expect(() => verifyIdentity("x" + token, key, address)).toThrow();
});
it("requires password, instance, whitelist and no ban", () => {
  const body = { instance, protocolVersion: PROTOCOL_VERSION, password: "secret", token };
  expect(authorize(body, { ...cfg, whitelist: [id] }, instance, key, address)).toBe(id);
  for (const options of [{ whitelist: ["76561198000000002"] }, { bans: [id] }, { password: "other" }])
    expect(() => authorize(body, { ...cfg, ...options }, instance, key, address)).toThrow();
  expect(() => authorize(body, cfg, randomUUID(), key, address)).toThrow();
});
it("restoring adds a revision and keeps the current bans", async () => {
  const dir = await mkdtemp(join(tmpdir(), "universe-server-"));
  const db = new Storage("genesis", dir);
  try {
    const doc = await seed(cfg);
    await db.save(doc, "original", 1);
    const [file] = (await readdir(join(dir, "genesis"))).filter((f) => f.startsWith("backup-"));
    await db.save({ ...doc, name: "New" }, "change");
    db.ban(id, true);
    await db.restore(join(dir, "genesis", file!));
    expect((await db.worlds.load("genesis"))?.name).toBe(doc.name);
    expect((await db.worlds.load("genesis", 2))?.name).toBe("New");
    expect(db.banned(id)).toBe(true);
    await db.save(doc, "rotation", 1);
    expect((await readdir(join(dir, "genesis"))).filter((f) => f.startsWith("backup-"))).toHaveLength(1);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
it("rejects a lockfile that differs from the installed one", async () => {
  await expect(catalog({ ...cfg, plugins: { "jump-pads": "1.0.1" } }, await seed(cfg))).rejects.toThrow(
    /lockfile/,
  );
});
it("a hang in one isolate does not prevent loading the other, and Node APIs do not exist", async () => {
  const host = new PluginHost({ createSandbox: createIsolate });
  const source = (id: string, body: string) => ({
    manifest: pluginManifestSchema.parse({
      id,
      engine: "^0.1.0",
      version: "1.0.0",
      entry: "dist/index.js",
      kind: "system",
    }),
    code: "module.exports.default={onLoad(){" + body + "}}",
  });
  try {
    await host.load([
      source("loop", "while(true){}"),
      source(
        "other",
        "if(typeof process!=='undefined'||typeof fetch!=='undefined') throw Error('API reachable');",
      ),
    ]);
    expect(host.plugin("loop")?.status).toBe("failed");
    expect(host.plugin("other")?.status).toBe("active");
  } finally {
    host.dispose();
  }
}, 10000);
