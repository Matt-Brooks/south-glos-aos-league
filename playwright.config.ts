import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const baseURL = `http://localhost:${port}`;
const chromium = { ...devices["Desktop Chrome"] };

/** Tests that change the shared database carry this tag and run last, one at a time. */
const MUTATES = /@mutates/;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    // Tests start as someone who has seen every release, so the What's new pop-up
    // stays out of the way. e2e/whats-new.spec.ts clears this to test the pop-up.
    storageState: {
      cookies: [
        {
          name: "whats_new_seen",
          value: "9999-12-31",
          domain: "localhost",
          path: "/",
          expires: -1,
          httpOnly: false,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [],
    },
  },

  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/, use: chromium },
    {
      name: "read-only",
      dependencies: ["setup"],
      fullyParallel: true,
      grepInvert: MUTATES,
      use: chromium,
    },
    {
      name: "mutating",
      dependencies: ["read-only"],
      fullyParallel: false,
      workers: 1,
      grep: MUTATES,
      use: chromium,
    },
  ],
  webServer: {
    // A production build is what users get, and it serves pages far faster.
    command: `pnpm exec tsx scripts/e2e-db.ts && pnpm exec next build && pnpm exec next start --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      PGLITE_DATA_DIR: ".e2e-db",
      E2E_LOCAL_DB: "1",
      UNIT_DATA_SOURCE: "fixture",
      ADMIN_PASSWORD: "e2e-password",
      SESSION_SECRET: "e2e-session-secret-at-least-32-characters",
    },
  },
});
