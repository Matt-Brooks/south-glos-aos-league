import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  // The tests share one local database and one of them changes it.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm exec tsx scripts/e2e-db.ts && pnpm exec next dev --turbopack --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PGLITE_DATA_DIR: ".e2e-db",
      UNIT_DATA_SOURCE: "fixture",
      ADMIN_PASSWORD: "e2e-password",
      SESSION_SECRET: "e2e-session-secret-at-least-32-characters",
    },
  },
});
