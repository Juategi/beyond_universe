import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { childReply, hostRequest } from "@universe/protocol";
import { DiskLibrary } from "./library.js";
import { EmbeddedHost, addresses } from "./host.js";
import { pullUrl, REPOSITORY } from "@universe/shared";
import { asset, home, isRepositoryPage, platformOrigin } from "./local.js";

describe("Biblioteca de escritorio", () => {
  let dir: string;
  let disk: DiskLibrary;
  const seeds = resolve("../../worlds");
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "universe-disk-"));
    disk = new DiskLibrary(dir, seeds);
  });
  afterEach(async () => {
    await disk.idle();
    await rm(dir, { recursive: true, force: true });
  });
  it("conserva cada revisión en orden y reabre la última en otra instancia", async () => {
    const doc = await disk.selected("genesis");
    await Promise.all(["Uno", "Dos"].map((name) => disk.invoke({ op: "save", document: { ...doc, name } })));
    const reopened = new DiskLibrary(dir, seeds);
    expect((await reopened.selected(doc.id)).name).toBe("Dos");
    expect(await reopened.invoke({ op: "load", id: doc.id, revision: 1 })).toMatchObject({ name: "Uno" });
    expect(await reopened.invoke({ op: "revisions", id: doc.id })).toHaveLength(2);
  });
  it("rechaza rutas, metadatos y documentos inválidos antes de escribir", async () => {
    await expect(disk.selected("../genesis")).rejects.toThrow();
    await expect(
      disk.invoke({ op: "setMeta", value: '{"version":1,"worlds":{"../x":{}}}' }),
    ).rejects.toThrow();
    await expect(disk.invoke({ op: "save", document: { id: "genesis" } })).rejects.toThrow();
    expect(await disk.invoke({ op: "list" })).toEqual([]);
  });
  it("solo permite eliminar desde la papelera y evita abrir partidas con mundos descartados", async () => {
    const id = "circuito";
    await disk.invoke({ op: "save", document: await disk.selected(id) });
    await expect(disk.invoke({ op: "remove", id })).rejects.toThrow("papelera");
    await disk.invoke({
      op: "setMeta",
      value: JSON.stringify({ version: 1, worlds: { [id]: { trashedAt: new Date().toISOString() } } }),
    });
    await expect(disk.selected(id)).rejects.toThrow("papelera");
    await disk.invoke({ op: "remove", id });
    expect(await disk.invoke({ op: "list" })).toEqual([]);
  });
  it("solo abre una interfaz local disponible y valida puerto, aforo y contraseña", async () => {
    const request = {
      world: "genesis",
      bind: "127.0.0.1",
      name: "Sala",
      port: 0,
      maxPlayers: 8,
      password: null,
    };
    expect(addresses()[0]).toBe(request.bind);
    expect(hostRequest.parse(request)).toEqual(request);
    for (const invalid of [
      { port: -1 },
      { port: 65536 },
      { maxPlayers: 1 },
      { password: "123" },
      { directory: "." },
      { world: "../x" },
    ])
      expect(hostRequest.safeParse({ ...request, ...invalid }).success).toBe(false);
    expect(childReply.safeParse({ type: "ready", port: 0 }).success).toBe(false);
    const host = new EmbeddedHost(disk, dir, dir, process.execPath);
    await expect(host.start({ ...request, bind: "0.0.0.0" })).rejects.toThrow("interfaz");
    await host.stop();
  });
});
it("solo sirve el índice y recursos del cliente. El permiso de evaluación se limita al worker", () => {
  expect(asset(new URL(home))?.headers["Content-Security-Policy"]).not.toContain("'unsafe-eval'");
  expect(asset(new URL("/assets/plugin-guest-12.js", home))?.headers["Content-Security-Policy"]).toContain(
    "'unsafe-eval'",
  );
  for (const path of [
    "https://app/index.html",
    "universe://other/index.html",
    "/assets/test.js.map",
    "/assets/..%2fmain.js",
    "/node.exe",
    "/package.json",
  ])
    expect(asset(new URL(path, home))).toBeUndefined();
});
it("solo admite orígenes HTTPS o locales para la plataforma opcional", () => {
  expect(platformOrigin(undefined)).toBeUndefined();
  expect(platformOrigin("http://localhost:5173")).toBe("http://localhost:5173");
  expect(platformOrigin("https://example.org")).toBe("https://example.org");
  for (const value of ["http://example.org", "https://example.org/x", "file:///tmp/"])
    expect(() => platformOrigin(value)).toThrow();
});
it("solo abre en el navegador las propuestas del repositorio", () => {
  expect(isRepositoryPage(pullUrl(12))).toBe(true);
  expect(isRepositoryPage(`https://github.com/${REPOSITORY}/pulls`)).toBe(true);
  for (const url of [
    "https://github.com/otra/cosa/pull/1",
    pullUrl(1) + "?x=1",
    pullUrl(1) + "/../../../login",
    "https://github.com.example.org/Juategi/beyond_universe/pull/1",
    "file:///C:/Windows/System32/calc.exe",
  ])
    expect(isRepositoryPage(url)).toBe(false);
});
