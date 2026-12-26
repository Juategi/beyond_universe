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
const cfg = serverConfigSchema.parse({ name: "Test", universeVersion: "0.1.0", password: "clave" });
it("verifica firma, dirección y caducidad sin conexión", () => {
  expect(verifyIdentity(token, key, address)).toBe(id);
  expect(() => verifyIdentity(token, key, address + "2")).toThrow();
  expect(() => verifyIdentity(token, key, address, (iat + 300) * 1000)).toThrow();
  expect(() => verifyIdentity("x" + token, key, address)).toThrow();
});
it("exige contraseña, instancia, lista de acceso y ausencia de veto", () => {
  const body = { instance, protocolVersion: PROTOCOL_VERSION, password: "clave", token };
  expect(authorize(body, { ...cfg, whitelist: [id] }, instance, key, address)).toBe(id);
  for (const options of [{ whitelist: ["76561198000000002"] }, { bans: [id] }, { password: "otra" }])
    expect(() => authorize(body, { ...cfg, ...options }, instance, key, address)).toThrow();
  expect(() => authorize(body, cfg, randomUUID(), key, address)).toThrow();
});
it("la restauración añade una revisión y conserva los vetos actuales", async () => {
  const dir = await mkdtemp(join(tmpdir(), "universe-server-"));
  const db = new Storage("genesis", dir);
  try {
    const doc = await seed(cfg);
    await db.save(doc, "original", 1);
    const [file] = (await readdir(join(dir, "genesis"))).filter((f) => f.startsWith("backup-"));
    await db.save({ ...doc, name: "Nuevo" }, "cambio");
    db.ban(id, true);
    await db.restore(join(dir, "genesis", file!));
    expect((await db.worlds.load("genesis"))?.name).toBe(doc.name);
    expect((await db.worlds.load("genesis", 2))?.name).toBe("Nuevo");
    expect(db.banned(id)).toBe(true);
    await db.save(doc, "rotación", 1);
    expect((await readdir(join(dir, "genesis"))).filter((f) => f.startsWith("backup-"))).toHaveLength(1);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
it("rechaza un lockfile distinto al instalado", async () => {
  await expect(catalog({ ...cfg, plugins: { "jump-pads": "1.0.1" } }, await seed(cfg))).rejects.toThrow(
    /Lockfile/,
  );
});
it("un bloqueo en un aislamiento no impide cargar el otro y las APIs de Node no existen", async () => {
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
      source("bucle", "while(true){}"),
      source(
        "otro",
        "if(typeof process!=='undefined'||typeof fetch!=='undefined') throw Error('API accesible');",
      ),
    ]);
    expect(host.plugin("bucle")?.status).toBe("failed");
    expect(host.plugin("otro")?.status).toBe("active");
  } finally {
    host.dispose();
  }
}, 10000);
