import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  assetsInclude: ["**/*.glb"],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:" + (process.env.PLATFORM_PORT ?? 3000) } },
  // Havok loads its own WASM; Vite's pre-bundling would break the path.
  optimizeDeps: { exclude: ["@babylonjs/havok"] },
  build: {
    target: "es2022",
    sourcemap: true,
    // WebGL/WebGPU shaders go in their own chunks, which Babylon requests on demand.
    chunkSizeWarningLimit: 3000,
  },
});
