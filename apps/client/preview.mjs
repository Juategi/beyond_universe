import { createPublicKey, verify } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { entries } from "tar";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
};
export async function servePackage(file, key, { workshop = false } = {}) {
  const name = basename(file, ".tar.gz");
  const bytes = await readFile(file);
  const signature = Buffer.from(await readFile(file + ".sig", "utf8"), "base64");
  if (
    !/^(v\d+\.\d+\.\d+|[a-f0-9]{40})$/.test(name) ||
    createPublicKey(key).asymmetricKeyType !== "ed25519" ||
    !verify(null, Buffer.concat([Buffer.from("universe:" + name + "\n"), bytes]), key, signature)
  )
    throw new Error("Firma del paquete no válida.");
  const assets = new Map();
  let size = 0;
  // Solo ficheros del cliente y siempre en memoria, sin extraer rutas de la propuesta.
  const prefix = workshop ? "apps/client/node_modules/.universe-workshop" : "apps/client/dist";
  for await (const entry of entries(bytes, { strict: true })) {
    const path = entry.path.slice(prefix.length);
    if (entry.type !== "File" || !entry.path.startsWith(prefix + "/") || !mime[extname(path)]) continue;
    size += entry.size;
    if (size > 96 * 1024 * 1024) throw new Error("Cliente demasiado grande.");
    assets.set(path, await entry.bytes());
  }
  if (!assets.has("/index.html")) throw new Error("Falta el cliente.");
  const server = createServer((req, res) => {
    const path = req.url.split("?")[0] || "/";
    const id = path === "/" ? "/index.html" : path;
    if (req.headers.host !== "127.0.0.1:" + server.address().port || !assets.has(id)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": mime[extname(id)],
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    });
    res.end(assets.get(id));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  return { url: "http://127.0.0.1:" + server.address().port, close: () => server.close() };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, pem] = process.argv;
  if (!file || !pem) throw new Error("Uso: node preview.mjs <paquete.tar.gz> <clave-publica.pem>");
  const { url } = await servePackage(file, await readFile(pem));
  console.log("Paquete verificado. Abre " + url + " en una ventana privada. Ctrl+C para terminar.");
}
