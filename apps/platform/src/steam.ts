import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject,
} from "node:crypto";
import { steamId } from "@universe/shared";
import { z } from "zod";
import { Problem } from "./governance.js";

const endpoint = "https://steamcommunity.com/openid/login";
const ns = "http://specs.openid.net/auth/2.0";
export const secret = () => randomBytes(32).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function signingKey(value = process.env.PLATFORM_PRIVATE_KEY) {
  if (!value && process.env.NODE_ENV === "production") throw new Error("PLATFORM_PRIVATE_KEY is missing.");
  const key = value
    ? createPrivateKey({ key: Buffer.from(value, "base64"), format: "der", type: "pkcs8" })
    : generateKeyPairSync("ed25519").privateKey;
  if (key.asymmetricKeyType !== "ed25519") throw new Error("An Ed25519 key is required.");
  return key;
}
export function publicKey(key: KeyObject) {
  return createPublicKey(key).export({ format: "pem", type: "spki" }).toString();
}
export function identity(key: KeyObject, sub: string, now: number, server?: string) {
  const iat = Math.floor(now / 1000);
  const encode = (data: unknown) => Buffer.from(JSON.stringify(data)).toString("base64url");
  const input =
    encode({ alg: "EdDSA", typ: "JWT" }) +
    "." +
    encode({ iss: "universe", aud: "universe-server", sub, server, iat, exp: iat + 300 });
  return input + "." + sign(null, Buffer.from(input), key).toString("base64url");
}

export class Steam {
  constructor(
    readonly simulated: string | undefined,
    private apiKey?: string,
  ) {
    if (simulated !== undefined) {
      if (process.env.NODE_ENV === "production")
        throw new Error("The Steam simulator is forbidden in production.");
      steamId.parse(simulated);
    }
  }

  login(callback: string) {
    if (this.simulated) return callback + "&simulated=1";
    return (
      endpoint +
      "?" +
      new URLSearchParams({
        "openid.ns": ns,
        "openid.mode": "checkid_setup",
        "openid.realm": new URL(callback).origin + "/",
        "openid.return_to": callback,
        "openid.identity": ns + "/identifier_select",
        "openid.claimed_id": ns + "/identifier_select",
      })
    );
  }

  async verify(query: Record<string, string>, callback: string, now: number) {
    if (this.simulated) return { id: this.simulated, created: now - 365 * 86400000 };
    const get = (k: string) => query["openid." + k];
    const signed = get("signed")?.split(",");
    const required = ["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce", "assoc_handle"];
    const claimed = get("claimed_id") ?? "";
    const id = /^https?:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/.exec(claimed)?.[1];
    const timestamp = Date.parse(get("response_nonce")?.slice(0, 20) ?? "");
    const denied = new Problem(401, "Steam could not confirm your identity.");
    if (
      !id ||
      get("mode") !== "id_res" ||
      get("ns") !== ns ||
      get("op_endpoint") !== endpoint ||
      get("return_to") !== callback ||
      get("identity") !== claimed ||
      !get("sig") ||
      required.some((k) => !get(k) || !signed?.includes(k)) ||
      !Number.isFinite(timestamp) ||
      Math.abs(timestamp - now) > 300000
    )
      throw denied;
    const body = new URLSearchParams(Object.entries(query).filter(([k]) => k.startsWith("openid.")));
    body.set("openid.mode", "check_authentication");
    const response = await fetch(endpoint, {
      method: "POST",
      body,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok || !/^is_valid:true\r?$/m.test(await response.text())) throw denied;
    return { id, created: await this.createdAt(id).catch(() => null) };
  }
  private async createdAt(id: string) {
    if (!this.apiKey) return null;
    const url = new URL("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/");
    url.search = new URLSearchParams({ key: this.apiKey, steamids: id }).toString();
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const profile = z
      .object({
        response: z.object({
          players: z.array(z.object({ steamid: z.literal(id), timecreated: z.int().positive().optional() })),
        }),
      })
      .parse(await res.json());
    const time = profile.response.players[0]?.timecreated;
    return time ? time * 1000 : null;
  }
}
