// Saves an invoice, a receipt and payslips as real PDF files in both languages and checks the number of pages.
import { readFileSync } from "node:fs";
import { BASE, launch, SHOTS, signIn } from "./helpers.mjs";

const browser = await launch();
const failures = [];
await Promise.all(["my", "en"].map(async (lang) => {
  const page = await signIn(browser, "admin", { lang });
  const list = (path) => page.evaluate(async (p) => (await (await fetch(`/api/finance/${p}`)).json()).results, path);
  const [invoices, payments, runs] = [await list("invoices"), await list("payments"), await list("payroll")];
  const papers = invoices.filter((i, n) => invoices.findIndex((x) => x.state === i.state) === n).map((i) => [`invoice-${i.state}`, `invoice/${i.id}`, 1]);
  const receipt = payments.find((p) => p.status === "posted");
  if (receipt) papers.push(["receipt", `receipt/${receipt.id}`, 1]);
  if (runs[0]) papers.push(["payslips", `payslips/${runs[0].id}`, runs[0].items?.length]);
  const paid = (await list("expenses?status=paid"))[0];
  if (paid) papers.push(["voucher", `voucher/${paid.id}`, 1]);
  for (const [name, path, pages] of papers) {
    await page.goto(`${BASE}/print/${path}`);
    await page.locator("article").first().waitFor();
    await page.waitForLoadState("networkidle");
    const file = `${SHOTS}/${lang}-${name}.pdf`;
    await page.pdf({ path: file, preferCSSPageSize: true, printBackground: false });
    const count = readFileSync(file, "latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length;
    console.log(lang, name, count, "page(s)", await page.title());
    if (pages && count !== pages) failures.push(`${lang} ${name}: ${count} pages instead of ${pages}`);
  }
  failures.push(...page.problems);
}));
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
console.log(failures.length ? failures.join("\n") : "All papers are fine");
process.exit(failures.length ? 1 : 0);
