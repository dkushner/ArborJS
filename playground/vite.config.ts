import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const source = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // Relative asset URLs work both locally and under /ArborJS/ on GitHub Pages.
  base: "./",
  // three.js and the editor are both needed at the start.
  build: { chunkSizeWarningLimit: 800 },
  resolve: {
    // Use the library source directly, so edits show up without a rebuild.
    alias: [
      { find: /^arborjs$/, replacement: source("../src/index.ts") },
      { find: /^arborjs\/three$/, replacement: source("../src/three/index.ts") },
    ],
  },
});
