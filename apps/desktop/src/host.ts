import { fork, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { childReply, hostRequest } from "@universe/protocol";
import type { DiskLibrary } from "./library.js";

export function addresses() {
  const result = ["127.0.0.1"];
  for (const entries of Object.values(networkInterfaces()))
    for (const item of entries ?? []) {
      if (
        item.family === "IPv4" &&
        !item.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address)
      )
        result.push(item.address);
    }
  return [...new Set(result)];
}
interface Active {
  child: ChildProcess;
  done: Promise<number | null>;
}

export class EmbeddedHost {
  private active?: Active | undefined;
  private queue = Promise.resolve();
  constructor(
    private library: DiskLibrary,
    private root: string,
    private data: string,
    private node: string,
  ) {}
  private serial<T>(work: () => Promise<T>) {
    const next = this.queue.then(work);
    this.queue = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  start(raw: unknown) {
    return this.serial(async () => {
      if (this.active) throw new Error("Ya hay una partida abierta.");
      const settings = hostRequest.parse(raw);
      if (!addresses().includes(settings.bind)) throw new Error("La interfaz de red no está disponible.");
      const document = await this.library.selected(settings.world);
      const fingerprint = createHash("sha256").update(JSON.stringify(document)).digest("hex");
      const directory = join(this.data, "hosted", fingerprint);
      const env: NodeJS.ProcessEnv = { NODE_ENV: "production" };
      for (const k of ["PATH", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE", "LOCALAPPDATA"])
        if (process.env[k]) env[k] = process.env[k];
      const child = fork(join(this.root, "apps/dedicated-server/dist/embedded.js"), [], {
        execPath: this.node,
        execArgv: ["--no-node-snapshot"],
        env,
        cwd: this.root,
        windowsHide: true,
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      });
      const done = new Promise<number | null>((resolve) =>
        child.once("close", (code) => {
          resolve(code);
        }),
      );
      const active = { child, done };
      this.active = active;
      try {
        const port = await new Promise<number>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error("El servidor tardó demasiado en arrancar.")),
            30000,
          );
          const fail = () => {
            clearTimeout(timer);
            reject(new Error("No se pudo iniciar el proceso del servidor."));
          };
          child.on("error", fail);
          child.once("exit", fail);
          child.once("message", (raw) => {
            clearTimeout(timer);
            const reply = childReply.safeParse(raw);
            if (!reply.success) return fail();
            if (reply.data.type === "error") return reject(new Error(reply.data.message));
            resolve(reply.data.port);
          });
          child.send({ type: "start", settings, document, directory });
        });
        return "http://" + settings.bind + ":" + port;
      } catch (error) {
        await this.end(active);
        this.active = undefined;
        throw error;
      }
    });
  }
  private async end(active: Active) {
    const { child, done } = active;
    if (child.connected) child.send({ type: "stop" });
    const timer = setTimeout(() => child.kill(), 12000);
    try {
      return await done;
    } finally {
      clearTimeout(timer);
    }
  }
  stop() {
    return this.serial(async () => {
      const active = this.active;
      this.active = undefined;
      if (active && (await this.end(active)) !== 0)
        throw new Error("El servidor terminó sin confirmar el guardado.");
    });
  }
}
