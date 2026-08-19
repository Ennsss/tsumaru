import { defineConfig } from "@playwright/test";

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
      command: "npm run dev -w apps/api",
      url: "http://127.0.0.1:3001/api/health",
      reuseExistingServer: true,
      timeout: 30_000,
      env: { DATABASE_URL: "./data/e2e.db" },
    },
    {
      command: "npm run dev -w apps/web",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
