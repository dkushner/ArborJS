import { defineConfig } from "@playwright/test";

const url = "http://localhost:4180/ArborJS/";
const { CI, BROWSER_PATH } = process.env;

export default defineConfig({
  testDir: ".",
  outputDir: "./results",
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  retries: CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: url,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      args: ["--enable-unsafe-swiftshader"],
      ...(BROWSER_PATH ? { executablePath: BROWSER_PATH } : {}),
    },
  },
  webServer: {
    // The same path as on GitHub Pages, so broken asset links show up here.
    command: "npm run build && npm run preview -- --base /ArborJS/ --port 4180 --strictPort",
    cwd: "..",
    url,
    reuseExistingServer: !CI,
  },
});
