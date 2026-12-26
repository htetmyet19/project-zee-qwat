// Opens every page in both languages and on a phone. Fails on console errors, sideways scrolling or missing translations.
import { BASE, launch, SHOTS, signIn } from "./helpers.mjs";

const PAGES = ["", "/fees", "/billing", "/collection", "/outstanding", "/concessions", "/refunds", "/expenses", "/payroll", "/budgets", "/reconciliation", "/ledger", "/reports", "/excel", "/settings"];
const browser = await launch();
const failures = [];
await Promise.all([["my", 1366, "admin"], ["en", 1366, "admin"], ["my", 390, "accountant"], ["en", 390, "cashier"]].map(async ([lang, width, user]) => {
  const page = await signIn(browser, user, { lang, width, height: width < 500 ? 800 : 900 });
  for (const path of PAGES) {
    if (user === "cashier" && ["/concessions", "/payroll", "/budgets", "/ledger", "/settings"].includes(path)) continue;
    await page.goto(`${BASE}/finance${path}`);
    await page.waitForLoadState("networkidle");
    const name = `${lang}-${width}${path.replace("/", "-") || "-home"}`;
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) failures.push(`${name}: scrolls sideways`);
    const words = await page.evaluate(() => document.querySelector("main").innerText + document.querySelector("aside").innerText);
    if (lang === "en" && /[\u1000-\u109f]/.test(await page.evaluate(() => document.querySelector("h1").innerText + document.querySelector("nav").innerText))) failures.push(`${name}: Burmese in English mode`);
    if (lang === "my" && !/[\u1000-\u109f]/.test(words)) failures.push(`${name}: no Burmese`);
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
    // Every tab must open: each one shows other data in the same place.
    for (let i = await page.locator("[data-tabs] button").count(); i--;) {
      await page.locator("[data-tabs] button").nth(i).click();
      await page.waitForLoadState("networkidle");
      if (!(await page.locator("h1").count())) { failures.push(`${name}: tab ${i + 1} breaks the page`); break; }
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) failures.push(`${name}: tab ${i + 1} scrolls sideways`);
    }
  }
  failures.push(...page.problems);
}));
// Chrome sometimes hangs while closing on Windows; do not let that hide the result.
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
console.log(failures.length ? failures.join("\n") : "All pages are fine");
process.exit(failures.length ? 1 : 0);
