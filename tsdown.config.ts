import { defineConfig, type UserConfig } from "tsdown";

const config: UserConfig = defineConfig({
  entry: { index: "src/index.ts", "three/index": "src/three/index.ts" },
  format: "esm",
  platform: "neutral",
  target: "es2023",
  dts: true,
  sourcemap: true,
  // Emit .js and .d.ts, matching the paths in package.json "exports".
  fixedExtension: false,
  publint: true,
});

export default config;
