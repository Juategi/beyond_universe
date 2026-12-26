import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  assetsInclude: ["**/*.glb"],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:" + (process.env.PLATFORM_PORT ?? 3000) } },
  // Havok carga su propio WASM; el pre-bundling de Vite rompería la ruta.
  optimizeDeps: { exclude: ["@babylonjs/havok"] },
  build: {
    target: "es2022",
    sourcemap: true,
    // Los shaders de WebGL/WebGPU van en chunks propios que Babylon pide bajo demanda.
    chunkSizeWarningLimit: 3000,
  },
});
