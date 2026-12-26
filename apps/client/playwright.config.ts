import { defineConfig, devices } from "@playwright/test";

const PORT = 5180;

// El cliente de movimiento se verifica en 5181. Los flujos anteriores se compilan aparte para regresión.
export default defineConfig({
  testDir: "e2e",
  testIgnore: ["**/desktop.e2e.ts", "**/graphics.e2e.ts"],
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      env: { VOTES_PORT: "3182", VOTES_ORIGIN: "http://localhost:5181" },
      command: "node e2e/votes.mjs",
      url: "http://127.0.0.1:3182/api/pulls",
      reuseExistingServer: false,
    },
    {
      env: { PLATFORM_PORT: "3182" },
      command: "node node_modules/vite/bin/vite.js preview --port 5181 --strictPort",
      url: "http://localhost:5181",
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: "node --no-node-snapshot ../platform/node_modules/tsx/dist/cli.mjs ../platform/e2e.mjs",
      url: "http://127.0.0.1:3180/health",
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      env: { PLATFORM_PORT: "3180" },
      command: `pnpm build:workshop && node node_modules/vite/bin/vite.js preview --outDir node_modules/.universe-workshop --port ${PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
