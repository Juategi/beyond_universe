import { spawn } from "node:child_process";
import electron from "electron";
const child = spawn(electron, ["."], {
  stdio: "inherit",
  env: { ...process.env, UNIVERSE_NODE: process.execPath },
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
