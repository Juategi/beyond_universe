export const home = "universe://app/index.html";
export function isLocal(url: URL) {
  return url.protocol === "universe:" && url.host === "app" && !url.username && !url.password;
}
/** Plataforma opcional para votar. Este archivo se distribuye sin dependencias. */
export function platformOrigin(value: string | undefined) {
  if (!value) return;
  const url = new URL(value);
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.origin !== value || !(url.protocol === "https:" || local))
    throw new Error("UNIVERSE_PLATFORM requiere un origen HTTPS, o HTTP en este equipo.");
  return value;
}
/** Páginas de las propuestas que se abren en el navegador del sistema. */
export function isRepositoryPage(url: string) {
  return /^https:\/\/github\.com\/Juategi\/beyond_universe\/(pulls|pull\/[1-9]\d*)$/.test(url);
}
const mime: Record<string, string> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  wasm: "application/wasm",
  svg: "image/svg+xml",
  png: "image/png",
  woff2: "font/woff2",
};
export function asset(url: URL) {
  if (
    !isLocal(url) ||
    !(url.pathname === "/index.html" || /^\/assets\/[\w.-]+\.(js|css|wasm|png|woff2|svg)$/.test(url.pathname))
  )
    return;
  const policy = url.pathname.startsWith("/assets/plugin-guest-")
    ? "default-src 'none'; script-src 'self' 'unsafe-eval'"
    : "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' http: https: ws: wss:; img-src 'self' data: blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
  return {
    file: url.pathname.slice(1),
    headers: {
      "Content-Type": mime[url.pathname.split(".").pop()!]!,
      "Content-Security-Policy": policy,
      "X-Content-Type-Options": "nosniff",
    },
  };
}
