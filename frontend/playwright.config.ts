// End-to-end tests against the running dev servers. Start them first
// (Django on :8000, `npm run dev` on :3000); this config does not start them.

import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  // Tests sign in as different demo users; they share one database, so keep
  // them in a single worker to stay predictable.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    // E2E_BROWSER=msedge or chrome uses the installed browser instead of Playwright's own.
    channel: process.env.E2E_BROWSER,
    // The tests read the English texts, whatever language the demo users prefer.
    storageState: {
      cookies: [
        { name: "NEXT_LOCALE", value: "en", domain: new URL(BASE_URL).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" },
      ],
      origins: [],
    },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
