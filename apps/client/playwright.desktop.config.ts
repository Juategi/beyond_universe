import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({ ...base, testIgnore: [], testMatch: "**/desktop.e2e.ts", timeout: 100000 });
