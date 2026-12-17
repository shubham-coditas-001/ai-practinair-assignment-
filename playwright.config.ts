import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

// Runs a production build ("pnpm build" first) on its own port and database, so demo data is never touched.
const port = 3100;
const db = `postgresql://postgres@127.0.0.1:${process.env.PG_PORT ?? "5433"}/incidenthub_e2e`;
Object.assign(process.env, {
  DATABASE_URL: db, DATABASE_DIRECT_URL: db, APP_URL: `http://localhost:${port}`, AUTH_TRUST_HOST: "true",
  EMAIL_PROVIDER: "log", SIMULATOR_ENABLED: "true", AI_ENABLED: "false", ALLOW_DEMO_SEED: "true",
});

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 240_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { ...devices["Desktop Chrome"], baseURL: process.env.APP_URL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: [
    {
      command: `pnpm exec prisma migrate deploy && pnpm exec tsx prisma/seed.ts && pnpm exec next start -p ${port}`,
      url: `${process.env.APP_URL}/api/health`, reuseExistingServer: false, timeout: 90_000,
    },
    { command: "pnpm worker:start", wait: { stdout: /worker started/ }, reuseExistingServer: false, timeout: 60_000 },
  ],
});
