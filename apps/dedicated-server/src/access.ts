import { createPublicKey, verify, timingSafeEqual, createHash } from "node:crypto";
import { accessSchema, steamId64, PROTOCOL_VERSION, type ServerConfig } from "@universe/protocol";
import { z } from "zod";

export function verifyIdentity(token: string, pem: string, address: string, now = Date.now()) {
  const [header, data, sig] = z.tuple([z.string(), z.string(), z.string()]).parse(token.split("."));
  const key = createPublicKey(pem);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !verify(null, Buffer.from(header + "." + data), key, Buffer.from(sig, "base64url"))
  )
    throw new Error("Firma no válida.");
  const decode = (part: string): unknown => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  z.strictObject({ alg: z.literal("EdDSA"), typ: z.literal("JWT") }).parse(decode(header));
  const claims = z
    .object({
      iss: z.literal("universe"),
      aud: z.literal("universe-server"),
      server: z.literal(address),
      sub: steamId64,
      iat: z.int(),
      exp: z.int(),
    })
    .parse(decode(data));
  if (claims.exp <= now / 1000 || claims.iat > now / 1000 + 10 || claims.exp - claims.iat !== 300)
    throw new Error("Credencial caducada.");
  return claims.sub;
}
const digest = (s: string) => createHash("sha256").update(s).digest();

export function authorize(body: unknown, cfg: ServerConfig, instance: string, key: string, address: string) {
  const data = accessSchema.parse(body);
  if (data.protocolVersion !== PROTOCOL_VERSION || data.instance !== instance)
    throw new Error("Información desactualizada.");
  if (cfg.password && !timingSafeEqual(digest(data.password ?? ""), digest(cfg.password)))
    throw new Error("Contraseña incorrecta.");
  if (cfg.auth === "none") return null;
  const id = verifyIdentity(data.token ?? "", key, address);
  if (cfg.bans.includes(id) || (cfg.whitelist.length && !cfg.whitelist.includes(id)))
    throw new Error("Sin acceso.");
  return id;
}
