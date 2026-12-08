import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke tests against a running local stack (`pnpm db:start` + seed).
 * Starts `pnpm dev` and `pnpm dev:console` if nothing is listening on :3000 / :3001. Chromium resolves
 * *.localhost by itself, so the portal hosts need no hosts-file entries.
 */
export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: process.env.E2E_APP_URL ?? "http://app.localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "pnpm --dir ../.. dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 180_000 },
    // The setup console, for tests that act as a platform operator.
    { command: "pnpm --dir ../.. dev:console", url: "http://localhost:3001/login", reuseExistingServer: true, timeout: 180_000 },
  ],
});
