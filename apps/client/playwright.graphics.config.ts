import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: process.env.UNIVERSE_WORKSHOP_TEST === "1" ? "**/workshop.graphics.ts" : "**/graphics.e2e.ts",
  workers: 1,
  timeout: 60000,
  reporter: "list",
});
