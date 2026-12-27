// Optional test with real Docker and Git. It does not use the publishing repository or its keys.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateKeyPairSync, verify } from "node:crypto";
import assert from "node:assert/strict";
import { demo } from "../../examples/agent-demo/index.mjs";
import { checkPackage } from "../client/preview-check.mjs";
import { testDatabase } from "./src/test-database.test-helper.ts";
import { buildApp } from "./src/app.ts";
import { Repository } from "./src/repository.ts";
import { settings } from "./src/auth.ts";
import { Steam, publicKey } from "./src/steam.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const temp = await mkdtemp(join(tmpdir(), "universe-flow-"));
const source = join(temp, "source"),
  bare = join(temp, "main.git");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
const { client, db } = await testDatabase();
const user = "76561198000000001";
let time = Date.now();
const cfg = {
  ...settings(),
  key: generateKeyPairSync("ed25519").privateKey,
  steam: new Steam(user),
  maintainers: [user],
  now: () => time,
};
const config = join(temp, "rules.yaml");
await writeFile(
  config,
  (await readFile(new URL("config/governance.yaml", import.meta.url), "utf8")).replace(
    "system: { quorum: 30",
    "system: { quorum: 1",
  ),
);
const app = await buildApp({ db, cfg, repo: new Repository(bare, temp, cfg.key), config, logger: true });
try {
  for (const path of git(root, "ls-files", "-co", "--exclude-standard", "-z").split("\0").filter(Boolean)) {
    if (
      path.startsWith(".claude/") ||
      !/(\.(?:[cm]?[jt]sx?|css|html|glb|json|yaml|sql|md|sh)|\.gitattributes|\.gitignore)$/.test(path)
    )
      continue;
    await mkdir(dirname(join(source, path)), { recursive: true });
    await copyFile(join(root, path), join(source, path));
  }
  git(source, "init", "-b", "main");
  git(source, "add", ".");
  git(source, "-c", "user.name=CI", "-c", "user.email=ci@universe.invalid", "commit", "-qm", "Base");
  git(temp, "clone", "--bare", source, bare);
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const login = await app.inject("/api/steam");
  const callback = await app.inject({
    url: login.headers.location.replace(cfg.origin, ""),
    cookies: { challenge: login.cookies[0].value },
  });
  let session = callback.cookies.find((c) => c.name === "universe").value;
  async function post(url, payload) {
    const r = await app.inject({
      method: "POST",
      url: "/api/" + url,
      cookies: { universe: session },
      headers: { "x-universe": "1" },
      payload,
    });
    assert.ok(r.statusCode < 300, r.body);
    return r.json();
  }
  const { token } = await post("tokens", { name: "Demo", scopes: ["proposals:create", "files:write"] });
  const p = await demo(origin, token);
  assert.match((await app.inject("/api/source?path=docs/PLUGINS.md")).json().content, /plugin/i);
  assert.ok((await app.inject("/api/proposals/" + p.id + "/diff")).json().diff.includes(p.target));
  const path = "proposals/" + p.id + "/";
  await post(path + "integration");
  await post(path + "vote", { approve: true });
  time += 73 * 3600000;
  // The human session is renewed after voting closes.
  const second = await app.inject("/api/steam");
  const renewed = await app.inject({
    url: second.headers.location.replace(cfg.origin, ""),
    cookies: { challenge: second.cookies[0].value },
  });
  session = renewed.cookies.find((c) => c.name === "universe").value;
  const merged = await post(path + "merge");
  assert.equal(merged.status, "merged", merged.report);
  assert.equal(git(bare, "rev-parse", "main"), git(bare, "rev-parse", merged.release));
  for (const [kind, name] of [
    ["preview", p.revision],
    ["release", merged.release],
  ]) {
    const url = "/api/" + path + "artifact/" + kind;
    const bytes = (await app.inject(url)).rawPayload;
    const sig = Buffer.from((await app.inject(url + ".sig")).body, "base64");
    assert.ok(
      verify(null, Buffer.concat([Buffer.from("universe:" + name + "\n"), bytes]), publicKey(cfg.key), sig),
    );
    const file = join(temp, p.id, name + ".tar.gz");
    await checkPackage(file, publicKey(cfg.key), p.target);
    console.log(kind, name, p.target);
  }
} finally {
  await app.close();
  await client.close();
  await rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
