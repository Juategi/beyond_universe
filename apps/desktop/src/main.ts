import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  session,
  type IpcMainInvokeEvent,
} from "electron";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DiskLibrary } from "./library.js";
import { EmbeddedHost, addresses } from "./host.js";
import { asset, home, isLocal, platformOrigin } from "./policy.js";

app.setName("Universe");
const testing = app.commandLine.getSwitchValue("renderer") === "null";
if (testing) app.disableHardwareAcceleration();
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", join(app.getPath("appData"), "Universe"));
const data = app.getPath("userData");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const library = new DiskLibrary(join(data, "library"), join(root, "worlds"));
const host = new EmbeddedHost(
  library,
  root,
  data,
  app.isPackaged ? join(root, "node.exe") : (process.env.UNIVERSE_NODE ?? "node"),
);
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
    s.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
    s.setPermissionCheckHandler(() => false);
  }
  protocol.handle("universe", async (request) => {
    const url = new URL(request.url);
    const local = asset(url);
    if (local && request.method === "GET") {
      try {
        return new Response(
          new Uint8Array(
            await readFile(
              join(
                root,
                app.isPackaged ? "apps/client/dist" : "apps/client/node_modules/.universe-workshop",
                local.file,
              ),
            ),
          ),
          {
            headers: local.headers,
          },
        );
      } catch {
        return new Response(null, { status: 404 });
      }
    }
    // Las respuestas de la plataforma son datos. Las navegaciones usan una ventana sin puente.
    if (platform && isLocal(url) && url.pathname.startsWith("/api/") && request.destination === "") {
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
    return new Response(null, { status: 404 });
  });
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 820,
    minHeight: 620,
    show: !testing,
    backgroundColor: "#080e19",
    webPreferences: {
      backgroundThrottling: !testing,
      additionalArguments: platform ? ["--universe-platform-enabled"] : [],
      preload: join(import.meta.dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const main = win.webContents;
  const entry = home + (testing ? "?renderer=null" : "");
  function handle(channel: string, work: (value: unknown) => unknown) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, value: unknown) => {
      const frame = event.senderFrame;
      if (event.sender !== main || !frame || frame !== main.mainFrame || frame.url.split("?")[0] !== home)
        throw new Error("Origen no autorizado.");
      return work(value);
    });
  }
  handle("library", (value) => library.invoke(value));
  handle("addresses", () => addresses());
  handle("start", (value) => host.start(value));
  handle("stop", () => host.stop());

  function visit(raw: string, returnToCommunity: boolean) {
    if (!platform) return;
    const url = new URL(raw);
    if (
      !isLocal(url) ||
      !/^\/api\/(steam|proposals\/[0-9a-f-]+\/(diff|artifact\/(preview|release)(\.sig)?))$/.test(url.pathname)
    )
      return;
    const remote = new BrowserWindow({
      parent: win,
      modal: url.pathname === "/api/steam",
      show: !testing,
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
        if (returnToCommunity) void win.loadURL(entry + (testing ? "&" : "?") + "community");
        remote.close();
      }
    }
    web.on("will-navigate", guard);
    web.on("will-redirect", guard);
    void remote.loadURL(platform + url.pathname).catch(() => {
      if (!remote.isDestroyed()) remote.close();
    });
  }
  main.on("will-navigate", (event, url) => {
    event.preventDefault();
    visit(url, true);
  });
  main.setWindowOpenHandler(({ url }) => {
    visit(url, false);
    return { action: "deny" };
  });
  main.on("will-prevent-unload", (event) => {
    if (
      dialog.showMessageBoxSync(win, {
        message: "Hay cambios sin guardar. ¿Salir del mundo?",
        buttons: ["Cancelar", "Salir sin guardar"],
        cancelId: 0,
        defaultId: 0,
      }) === 1
    )
      event.preventDefault();
  });
  const stop = () =>
    host.stop().catch((err: unknown) => dialog.showErrorBox("Guardado de la sala", String(err)));
  main.on("render-process-gone", () => void stop());
  main.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) void stop();
  });
  win.on("closed", () => {
    void Promise.all([stop(), library.idle()]).then(() => app.quit());
  });
  app.on("window-all-closed", () => {
    /* El cierre espera al servidor y la biblioteca. */
  });
  app.on("second-instance", () => {
    if (!win.isDestroyed()) {
      win.restore();
      win.focus();
    }
  });
  await win.loadURL(entry);
}
if (app.requestSingleInstanceLock()) void app.whenReady().then(open);
else app.quit();
