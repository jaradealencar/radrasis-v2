import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

const plugins = [react(), tailwindcss()];

export default defineConfig({
  plugins,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    // Pula o cálculo de tamanho gzip de cada chunk no fim do build (economiza memória e tempo).
    reportCompressedSize: false,
    // Duas páginas: o app React (index.html) e o CPQ Letreiros Express, que continua sendo um HTML monolítico mas agora passa pelo
    // Vite para carregar a ilha React do 3D (client/src/cpq3d/main.tsx). A URL pública /cpq-letreiros-express.html não muda.
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, "client", "index.html"),
        cpq: path.resolve(import.meta.dirname, "client", "cpq-letreiros-express.html"),
      },
    },
  },
  server: {
    host: true,
    allowedHosts: ["localhost", "127.0.0.1"],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
