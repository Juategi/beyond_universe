#!/usr/bin/env node
import { buildPlugin, PluginBuildError } from "./build.mjs";

const [command = "help", dir = "."] = process.argv.slice(2);

if (command === "build") {
  try {
    const { manifest, outFile, bytes, integrity } = await buildPlugin(dir);
    console.log(`✓ ${manifest.id}@${manifest.version} → ${outFile} (${(bytes / 1024).toFixed(1)} kB)`);
    console.log(`  integridad: ${integrity}`);
  } catch (err) {
    console.error(err instanceof PluginBuildError ? `✗ ${err.message}` : err);
    process.exit(1);
  }
} else {
  console.log("Uso: universe-plugin build [carpeta-del-plugin]");
  process.exit(command === "help" ? 0 : 1);
}
