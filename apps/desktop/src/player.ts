import { app, BrowserWindow, Menu, protocol, session, shell } from "electron";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { asset, home, isRepositoryPage, platformOrigin } from "./local.js";
import { relay, visit } from "./remote.js";

app.setName("Universe");
const headless = app.commandLine.getSwitchValue("renderer") === "null";
if (headless) app.disableHardwareAcceleration();
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", join(app.getPath("appData"), "Universe", "movement"));
const platform = platformOrigin(process.env.UNIVERSE_PLATFORM);
protocol.registerSchemesAsPrivileged([
  {
    scheme: "universe",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

async function open() {
  Menu.setApplicationMenu(null);
  const community = session.fromPartition("persist:community");
  for (const s of [community, session.defaultSession]) {
    // El juego solo puede copiar texto al portapapeles, para el prompt del agente.
    const allowed = (permission: string) =>
      s === session.defaultSession && permission === "clipboard-sanitized-write";
    s.setPermissionRequestHandler((_contents, permission, answer) => answer(allowed(permission)));
    s.setPermissionCheckHandler((_contents, permission) => allowed(permission));
  }
  protocol.handle("universe", async (request) => {
    const local = asset(new URL(request.url));
    if (!local) return relay(platform, community, request);
    if (request.method !== "GET") return new Response(null, { status: 404 });
    try {
      const data = await readFile(join(import.meta.dirname, "../../client/dist", local.file));
      return new Response(new Uint8Array(data), {
        headers: {
          ...local.headers,
          "Content-Security-Policy":
            "default-src 'self'; connect-src 'self' https://api.github.com; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'",
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 640,
    minHeight: 480,
    show: !headless,
    backgroundColor: "#0a0d14",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: !headless,
    },
  });
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isRepositoryPage(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  const entry = home + (headless ? "?renderer=null" : "");
  win.webContents.on("will-navigate", (event, url) => {
    event.preventDefault();
    visit(url, {
      platform,
      community,
      parent: win,
      show: !headless,
      onReturn: () => void win.loadURL(entry + (headless ? "&" : "?") + "community"),
    });
  });
  app.on("second-instance", () => {
    if (!win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  await win.loadURL(entry);
}

if (app.requestSingleInstanceLock()) void app.whenReady().then(open);
else app.quit();
