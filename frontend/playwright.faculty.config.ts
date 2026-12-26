// Faculty browser tests: `npx playwright test -c playwright.faculty.config.ts`.
// Starts its own Django (:8100, database zeeqwat_e2e, rebuilt each run) and a
// production build of the frontend (:3100), so your dev servers and demo data
// are left alone. The shared foundation tests run here too.

import { existsSync } from "node:fs";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const BACKEND_URL = "http://127.0.0.1:8100";
const FRONTEND_URL = "http://localhost:3100";
const venv = path.resolve("..", "backend", ".venv");
const windowsPython = path.join(venv, "Scripts", "python.exe");
export const PYTHON = existsSync(windowsPython) ? windowsPython : path.join(venv, "bin", "python");
export const BACKEND_ENV = { POSTGRES_DB: "zeeqwat_e2e", FRONTEND_URL };

export default defineConfig({
  fullyParallel: true,
  workers: 3,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results/faculty",
  use: {
    baseURL: FRONTEND_URL,
    // The installed browser, so nothing has to be downloaded.
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "faculty", testDir: "e2e-faculty", use: { viewport: devices["Desktop Chrome"].viewport } },
    { name: "foundation", testDir: "e2e", fullyParallel: false, use: { viewport: devices["Desktop Chrome"].viewport } },
  ],
  webServer: [
    {
      command: `"${PYTHON}" ../backend/scripts/e2e_server.py 127.0.0.1:8100`,
      env: BACKEND_ENV,
      url: `${BACKEND_URL}/api/auth/csrf/`,
      timeout: 60_000,
    },
    {
      command: "npm run build && npx next start -p 3100",
      env: { BACKEND_URL, FRONTEND_URL },
      url: `${FRONTEND_URL}/login`,
      timeout: 180_000,
    },
  ],
});
