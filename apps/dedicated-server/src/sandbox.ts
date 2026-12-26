import ivm from "isolated-vm";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
import type { SandboxFactory } from "@universe/plugin-runtime";

let bootstrap: string | undefined;
function guest() {
  if (!bootstrap) {
    const entry = createRequire(import.meta.url).resolve("@universe/plugin-runtime/guest");
    const bundle = buildSync({
      entryPoints: [entry],
      bundle: true,
      format: "iife",
      globalName: "guest",
      write: false,
      platform: "browser",
      minify: true,
    });
    bootstrap =
      bundle.outputFiles[0]!.text +
      `
 globalThis.performance={now:Date.now};
 globalThis.structuredClone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
 (()=>{
 let receive, result;
 const parse=JSON.parse,stringify=JSON.stringify;
 guest.startGuest({onMessage:fn=>{receive=fn},post:msg=>{result=stringify(msg)}});
 return input=>{result=undefined;receive(parse(input));return result};
 })()`;
  }
  return bootstrap;
}

// El único valor que cruza el límite de V8 es texto JSON. No se inyectan referencias del host.
export const createIsolate: SandboxFactory = (manifest) => {
  const isolate = new ivm.Isolate({ memoryLimit: Math.max(8, manifest.limits.memoryMb) });
  const context = isolate.createContextSync();
  const run = context.evalSync(guest(), { reference: true, timeout: 2000 });
  let receive: (msg: unknown) => void;
  let fail: (why: string) => void;
  return {
    listen(message, error) {
      receive = message;
      fail = error;
    },
    post(message) {
      if (isolate.isDisposed) return;
      const start = isolate.cpuTime;
      void run
        .apply(undefined, [JSON.stringify(message)], {
          timeout: message.t === "load" ? 1500 : 60,
          result: { copy: true },
        })
        .then((output: unknown) => {
          if (isolate.isDisposed || message.t === "unload") return;
          if (typeof output !== "string" || output.length > 2_000_000)
            throw new Error("Respuesta excesiva o vacía");
          const data = JSON.parse(output);
          if (data?.t === "result") data.cpuMs = Number(isolate.cpuTime - start) / 1e6;
          receive(data);
        })
        .catch((e: unknown) => {
          if (!isolate.isDisposed) fail(String(e));
        });
    },
    terminate() {
      if (!isolate.isDisposed) isolate.dispose();
    },
  };
};
