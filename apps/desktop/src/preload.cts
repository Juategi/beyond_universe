// El preload de Electron en sandbox usa CommonJS y solo importa el puente nativo.
// eslint-disable-next-line @typescript-eslint/no-require-imports
import electron = require("electron");
const { contextBridge, ipcRenderer } = electron;

// Sin canales arbitrarios, rutas del sistema ni acceso directo a Node.
contextBridge.exposeInMainWorld("universeDesktop", {
  platformEnabled: process.argv.includes("--universe-platform-enabled"),
  list: () => ipcRenderer.invoke("library", { op: "list" }),
  load: (id: string, revision?: number) => ipcRenderer.invoke("library", { op: "load", id, revision }),
  save: (document: unknown, note?: string) => ipcRenderer.invoke("library", { op: "save", document, note }),
  revisions: (id: string) => ipcRenderer.invoke("library", { op: "revisions", id }),
  remove: (id: string) => ipcRenderer.invoke("library", { op: "remove", id }),
  getMeta: () => ipcRenderer.invoke("library", { op: "getMeta" }),
  setMeta: (value: string) => ipcRenderer.invoke("library", { op: "setMeta", value }),
  addresses: () => ipcRenderer.invoke("addresses"),
  start: (options: unknown) => ipcRenderer.invoke("start", options),
  stop: () => ipcRenderer.invoke("stop"),
});
