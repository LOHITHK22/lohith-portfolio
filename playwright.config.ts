import { defineConfig, devices } from "@playwright/test";
import { ADMIN_E2E_ENV, ADMIN_E2E_PORT } from "./tests/fixtures/admin-env.mjs";

// End-to-end tests for /event and regression checks for existing pages.
// Runs against a production build (`npm run build` first) using the locally
// installed Google Chrome, so no browser download is needed.
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  // Keep evidence of every failure: the failed assertion and output (JSON report), a trace and a screenshot.
  reporter: [["list"], ["json", { outputFile: "playwright-report/results.json" }]],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  projects: [
    { name: "desktop-chrome", use: { viewport: { width: 1366, height: 860 } } },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 7"], channel: "chrome" },
      grep: /@mobile/,
    },
  ],
  webServer: [
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/event`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      // The same build with a test-only owner configuration: exercises sign-in failures, sessions and action checks.
      command: `npx next start -p ${ADMIN_E2E_PORT}`,
      url: `http://localhost:${ADMIN_E2E_PORT}/robots.txt`,
      env: ADMIN_E2E_ENV,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
