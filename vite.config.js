import { resolve } from "node:path";
export default {
  base: "./",
  optimizeDeps: { exclude: ["unkernel"] },
  build: {
    target: "esnext",
    rollupOptions: { input: {
      index: resolve(import.meta.dirname, "index.html"),
      demo: resolve(import.meta.dirname, "demo.html"),
      install: resolve(import.meta.dirname, "install.html"),
    } },
  },
  server: { headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } },
  preview: { headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } },
};
