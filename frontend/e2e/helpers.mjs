import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

export const BASE = process.env.E2E_URL ?? "http://localhost:3000";
export const SHOTS = process.env.E2E_SHOTS ?? "test-results";
mkdirSync(SHOTS, { recursive: true });
export const launch = () => chromium.launch({ channel: process.env.E2E_BROWSER ?? "chrome" });

export async function signIn(browser, user, { lang = "my", width = 1366, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  if (lang === "en") await context.addCookies([{ name: "zq-lang", value: "en", url: BASE }]);
  const page = await context.newPage();
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && page.problems.push(`${page.url()}: ${m.text()}`));
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState("networkidle");
  await page.fill("[name=username]", user);
  await page.fill("[name=password]", "demo-1234");
  await page.click("[type=submit]");
  await page.waitForURL(`${BASE}/finance`);
  return page;
}
