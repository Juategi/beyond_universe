import { app, BrowserWindow, Menu, protocol, session } from "electron";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { asset, home } from "./local.js";

app.setName("Universe");
const headless = app.commandLine.getSwitchValue("renderer") === "null";
if (headless) app.disableHardwareAcceleration();
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", join(app.getPath("appData"), "Universe", "movement"));
protocol.registerSchemesAsPrivileged([
  {
    scheme: "universe",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

async function open() {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  protocol.handle("universe", async (request) => {
    const local = asset(new URL(request.url));
    if (request.method !== "GET" || !local) return new Response(null, { status: 404 });
    try {
      const data = await readFile(join(import.meta.dirname, "../../client/dist", local.file));
      return new Response(new Uint8Array(data), {
        headers: {
          ...local.headers,
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'",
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
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  app.on("second-instance", () => {
    if (!win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  await win.loadURL(home + (headless ? "?renderer=null" : ""));
}

if (app.requestSingleInstanceLock()) void app.whenReady().then(open);
else app.quit();
