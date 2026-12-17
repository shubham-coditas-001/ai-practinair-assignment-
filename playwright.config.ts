import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

// Runs against a production build ("pnpm build" first) and a seeded database.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { ...devices["Desktop Chrome"], baseURL: process.env.APP_URL, trace: "retain-on-failure" },
  webServer: [
    { command: "pnpm start", url: `${process.env.APP_URL}/api/health`, reuseExistingServer: true, timeout: 60_000 },
    // The worker has no URL of its own; tests that need it wait for a fresh heartbeat in /api/health.
    { command: "pnpm worker:start", wait: { stdout: /worker started/ }, reuseExistingServer: false, timeout: 60_000 },
  ],
});
