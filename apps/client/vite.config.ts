import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // Havok carga su propio WASM; el pre-bundling de Vite rompería la ruta.
  optimizeDeps: { exclude: ["@babylonjs/havok"] },
  build: {
    target: "es2022",
    sourcemap: true,
    // El chunk del juego (~2,6 MB, ~630 kB gzip, casi todo Babylon) solo se descarga al entrar en PLAY;
    // el menú carga sin él. Reducirlo (imports .pure, un solo backend) está anotado como pendiente.
    // Los shaders de WebGL/WebGPU van en chunks propios que Babylon pide bajo demanda.
    chunkSizeWarningLimit: 3000,
  },
});
