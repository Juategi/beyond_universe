import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Problem } from "./governance.js";

// Solo se entrega un archivo Git por stdin. Sin directorios compartidos, secretos ni socket Docker.
async function container(dir: string, stage: "test" | "build") {
  const script = await readFile(new URL("../../../infra/checks.sh", import.meta.url), "utf8");
  const name = "universe-" + randomUUID();
  const git = spawn("git", ["archive", "HEAD"], { cwd: dir, windowsHide: true });
  const proc = spawn(
    "docker",
    [
      "run",
      "--rm",
      "-i",
      "--name",
      name,
      "--pull=never",
      "--network=none",
      "--read-only",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--memory=4g",
      "--cpus=3",
      "--pids-limit=384",
      "--tmpfs=/tmp:exec,size=2g,mode=1777",
      "-w",
      "/tmp",
      "universe-checks:local",
      "exec 3>&1 1>&2\n" + script,
      "checks",
      stage,
    ],
    { windowsHide: true },
  );
  let log = "",
    size = 0;
  const output: Buffer[] = [];
  let stopped = false;
  const cancel = () => {
    if (stopped) return;
    stopped = true;
    spawn("docker", ["kill", name], { windowsHide: true, stdio: "ignore" }).on("error", () => {});
    proc.kill();
  };
  const timer = setTimeout(cancel, 300000);
  git.stdout.pipe(proc.stdin);
  proc.stdin.on("error", () => {
    git.kill();
  });
  proc.stdout.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size > 64000000) {
      cancel();
      return;
    }
    output.push(chunk);
  });
  proc.stderr.on("data", (chunk) => {
    log = (log + chunk.toString()).slice(-8000);
  });
  const exit = (child: typeof git) =>
    new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
  try {
    const codes = await Promise.all([exit(git), exit(proc)]);
    if (codes.some((c) => c !== 0) || size > 64000000 || (stage === "build" && !size))
      throw new Problem(422, "Error de CI (" + stage + "). " + log);
    return Buffer.concat(output);
  } finally {
    clearTimeout(timer);
  }
}
export async function checks(dir: string) {
  await container(dir, "test");
  // El build parte otra vez del commit, sin archivos que hayan podido escribir los tests.
  return container(dir, "build");
}
