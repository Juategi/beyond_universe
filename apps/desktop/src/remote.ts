import { BrowserWindow, type Session } from "electron";
import { isLocal } from "./local.js";

/** Reenvía /api a la plataforma. Las respuestas son datos. Las navegaciones usan una ventana sin puente. */
export async function relay(platform: string | undefined, community: Session, request: Request) {
  const url = new URL(request.url);
  if (!platform || !isLocal(url) || !url.pathname.startsWith("/api/") || request.destination !== "")
    return new Response(null, { status: 404 });
  try {
    const headers = new Headers();
    if (request.headers.get("X-Universe") === "1") headers.set("X-Universe", "1");
    if (request.headers.has("content-type")) headers.set("content-type", "application/json");
    const res = await community.fetch(platform + url.pathname + url.search, {
      method: request.method,
      headers,
      credentials: "include",
      redirect: "error",
      body: request.body ? await request.arrayBuffer() : null,
    });
    return new Response(res.body, {
      status: res.status,
      headers: {
        "Content-Type": "application/json",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

/** Abre una página de la plataforma, como el acceso con Steam. `onReturn` avisa al volver a la comunidad. */
export function visit(
  raw: string,
  options: {
    platform: string | undefined;
    community: Session;
    parent: BrowserWindow;
    show: boolean;
    onReturn?: () => void;
  },
) {
  const { platform, community, parent, show, onReturn } = options;
  if (!platform) return;
  const url = new URL(raw);
  if (
    !isLocal(url) ||
    !/^\/api\/(steam|proposals\/[0-9a-f-]+\/(diff|artifact\/(preview|release)(\.sig)?))$/.test(url.pathname)
  )
    return;
  const remote = new BrowserWindow({
    parent,
    modal: url.pathname === "/api/steam",
    show,
    width: 940,
    height: 740,
    webPreferences: { session: community, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const web = remote.webContents;
  web.setWindowOpenHandler(() => ({ action: "deny" }));
  function guard(event: { preventDefault(): void }, target: string) {
    const next = new URL(target);
    if (next.origin !== platform && next.origin !== "https://steamcommunity.com") event.preventDefault();
    if (next.origin === platform && next.pathname === "/" && next.searchParams.has("community")) {
      event.preventDefault();
      onReturn?.();
      remote.close();
    }
  }
  web.on("will-navigate", guard);
  web.on("will-redirect", guard);
  void remote.loadURL(platform + url.pathname).catch(() => {
    if (!remote.isDestroyed()) remote.close();
  });
}
