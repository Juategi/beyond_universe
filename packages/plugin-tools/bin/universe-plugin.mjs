#!/usr/bin/env node
import { buildPlugin, PluginBuildError } from "./build.mjs";

const [command = "help", dir = "."] = process.argv.slice(2);

if (command === "build") {
  try {
    const { manifest, outFile, bytes, integrity } = await buildPlugin(dir);
    console.log(`✓ ${manifest.id}@${manifest.version} → ${outFile} (${(bytes / 1024).toFixed(1)} kB)`);
    console.log(`  integrity: ${integrity}`);
  } catch (err) {
    console.error(err instanceof PluginBuildError ? `✗ ${err.message}` : err);
    process.exit(1);
  }
} else {
  console.log("Usage: universe-plugin build [plugin-folder]");
  process.exit(command === "help" ? 0 : 1);
}
