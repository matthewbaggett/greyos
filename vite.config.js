import { resolve } from "node:path";
const coi = process.env.NO_COI ? {} : { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };
export default {
  base: "./",
  optimizeDeps: { exclude: ["unkernel"] },
  build: {
    target: "esnext",
    rollupOptions: { input: {
      index: resolve(import.meta.dirname, "index.html"),
      demo: resolve(import.meta.dirname, "demo.html"),
      install: resolve(import.meta.dirname, "install.html"),
      live: resolve(import.meta.dirname, "live-background/index.html"),
    } },
  },
  server: { headers: coi },
  preview: { headers: coi },
};
