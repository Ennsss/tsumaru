import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:5173",
    // planeptune.us (Cloudflare) serves challenges to the default HeadlessChrome UA; a real browser UA matches what actual users send
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node node_modules/tsx/dist/cli.mjs apps/api/src/index.ts",
      url: "http://127.0.0.1:3001/api/health",
      reuseExistingServer: true,
      timeout: 60_000,
      env: {
        DATABASE_URL: resolve("apps/api/data/e2e.db"),
        CATALOG_AUTOCRAWL: "0",
      },
    },
    {
      command: "node node_modules/vite/bin/vite.js apps/web --host 127.0.0.1 --port 5173",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
