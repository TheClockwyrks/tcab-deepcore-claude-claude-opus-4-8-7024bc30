import { defineConfig } from "vite";

// Relative base so the built site works under any sub-path (e.g. /runs/<id>/build/).
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    assetsInlineLimit: 0,
    target: "es2020",
  },
});
