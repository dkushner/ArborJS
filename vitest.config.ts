import { fileURLToPath } from "node:url";
import { defineConfig, type ViteUserConfig } from "vitest/config";

const source = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const config: ViteUserConfig = defineConfig({
  resolve: {
    alias: [
      { find: /^arborjs$/, replacement: source("./src/index.ts") },
      { find: /^arborjs\/three$/, replacement: source("./src/three/index.ts") },
    ],
  },
  test: {
    include: ["test/**/*.test.ts", "playground/test/**/*.test.ts"],
  },
});

export default config;
