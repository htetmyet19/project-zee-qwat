// Clicks through the main workflows with one browser session per role. Run it on fresh demo data (seed_demo).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { BASE, launch, SHOTS, signIn } from "./helpers.mjs";

const browser = await launch();
const [admin, manager, accountant, cashier] = await Promise.all(["admin", "manager", "accountant", "cashier"].map((u) => signIn(browser, u, { lang: "en" })));
const go = async (page, path) => { await page.goto(`${BASE}/finance/${path}`); await page.waitForLoadState("networkidle"); };
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/flow-${name}.png` });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const label = (page, name) => page.getByLabel(name, { exact: false }).last();
const toast = (page, text) => page.locator("[aria-live=assertive]").getByText(text).waitFor({ timeout: 8000 });
const png = `${SHOTS}/bill.png`;
writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
const approve = async (page) => { await button(page, "Approve").first().click(); await button(page, "Yes, approve").click(); await toast(page, "Approved"); };
const flows = {
  async "cash payment, with Burmese digits, then a printed receipt"() {
    await go(cashier, "collection");
    await label(cashier, "Find the student").fill("S005");
    await cashier.getByRole("button", { name: /S005/ }).click();
    await label(cashier, "Amount received").fill("၁၀၀၀၀");
    assert.equal(await label(cashier, "Amount received").inputValue(), "10,000");
    await cashier.getByRole("radio", { name: "Cash office" }).check();
    await cashier.getByText("Still to pay after this").waitFor();
    await shot(cashier, "collect");
    await cashier.getByRole("button", { name: /^Take payment and make receipt/ }).click();
    await cashier.getByText("Payment received").waitFor();
    const [paper] = await Promise.all([cashier.context().waitForEvent("page"), cashier.getByRole("link", { name: "Print receipt" }).click()]);
    await paper.getByText("Amount received").waitFor();
    await button(paper, "မြန်မာ").click();
    await paper.getByText("လက်ခံရရှိငွေ").waitFor();
    await paper.screenshot({ path: `${SHOTS}/flow-receipt.png` });
    await paper.close();
    await cashier.evaluate(() => { document.cookie = "zq-lang=en; path=/"; });
  },
  async "transfer is checked by another person"() {
    await go(accountant, "collection?tab=check");
    await accountant.getByRole("button", { name: "Money arrived" }).first().click();
    await toast(accountant, "The receipt is ready");
    await accountant.getByRole("button", { name: "Not found" }).first().click();
    await accountant.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
    await accountant.getByText("Fill in this field").waitFor();
    await label(accountant, "Reason").fill("Not in the account");
    await accountant.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
    await toast(accountant, "The guardian was told");
  },
  async "refund is approved and paid back"() {
    await go(manager, "refunds");
    await shot(manager, "refunds");
    await approve(manager);
    await button(manager, "Pay back").first().click();
    await manager.getByRole("dialog").getByRole("radio", { name: "Cash office" }).check();
    await manager.getByRole("dialog").getByRole("button", { name: "Pay", exact: true }).click();
    await manager.getByText("Done").first().waitFor();
  },
  async "over-budget expense goes to the admin and is paid"() {
    await go(admin, "expenses");
    await approve(admin);
    await admin.getByRole("button", { name: "Pay", exact: true }).first().click();
    await admin.getByRole("dialog").getByRole("radio", { name: "School bank account" }).check();
    await admin.getByRole("dialog").getByRole("button", { name: "Pay", exact: true }).click();
    await admin.getByRole("status").or(admin.getByText(/^PV-2026/).first()).first().waitFor();
    await button(admin, "Paid").click();
    const [voucher] = await Promise.all([admin.context().waitForEvent("page"), admin.getByRole("link", { name: "Print voucher" }).first().click()]);
    await voucher.getByText("Amount paid").waitFor();
    await voucher.close();
  },
};
const second = {
  async "new expense with a bill"() {
    await go(cashier, "expenses");
    await button(cashier, "New expense").click();
    await label(cashier, "Kind of expense").selectOption({ index: 1 });
    await label(cashier, "What is it for").fill("Light bulbs");
    await label(cashier, "Amount (Ks)").fill("15000");
    await cashier.setInputFiles("input[type=file]", png);
    await shot(cashier, "expense");
    await button(cashier, "Send for approval").click();
    await toast(cashier, "Sent for approval");
    await cashier.getByText("Light bulbs").waitFor();
  },
  async "payroll is calculated and submitted"() {
    await go(accountant, "payroll");
    await button(accountant, "Start a month").click();
    await button(accountant, "Work out salaries").click();
    await button(accountant, "Send for approval").waitFor();
    await accountant.getByRole("dialog").waitFor({ state: "detached" });
    await shot(accountant, "payroll");
    await button(accountant, "Send for approval").click();
    await toast(accountant, "Sent to the school admin");
  },
  async "new fee structure from a copy"() {
    await go(manager, "fees");
    await manager.getByRole("button", { name: "Copy and change" }).first().click();
    await shot(manager, "fees");
    await button(manager, "Submit for approval").click();
    await toast(manager, "Sent to the school admin");
  },
  async "cash count shows the difference and asks why"() {
    await go(admin, "reconciliation");
    await button(admin, "Count Cash office").click();
    await label(admin, "Cash you counted").fill("1000");
    await admin.getByText(/less than there should be/).waitFor();
    assert(await button(admin, "Send for approval").isDisabled());
    await shot(admin, "count");
    await admin.keyboard.press("Escape");
    await go(admin, "ledger");
    await button(admin, "Close a month").click();
    await admin.getByRole("button", { name: "Close this month", exact: true }).first().click();
    await admin.getByText("The period has not ended yet.").waitFor();
  },
};
const third = {
  async "from who still owes to a payment for that student"() {
    await go(admin, "outstanding");
    const name = await admin.locator("tbody tr").first().locator("td button").first().innerText();
    await button(admin, "Remind").first().click();
    await toast(admin, "The reminder is in the family's messages");
    await admin.getByRole("link", { name: "Take payment" }).first().click();
    await admin.waitForURL(/collection\?student=/);
    await admin.getByRole("button", { name: /^All of it/ }).waitFor();
    assert((await admin.locator("main").innerText()).includes(name));
    await admin.getByRole("button", { name: /^All of it/ }).click();
    assert.notEqual(await label(admin, "Amount received").inputValue(), "");
    assert(await admin.getByRole("button", { name: /^Take payment and make receipt/ }).isDisabled());
    await shot(admin, "from-owes");
  },
  async "home buttons open the right form, and a refund explains its choices"() {
    await go(cashier, "");
    await cashier.getByRole("link", { name: /Record an expense/ }).click();
    await cashier.getByRole("dialog").getByText("Picture of the bill").waitFor();
    await cashier.getByText("More details").click();
    await label(cashier, "How it is bought").waitFor();
    await cashier.keyboard.press("Escape");
    await go(cashier, "refunds");
    await button(cashier, "New request").click();
    await cashier.getByRole("radio", { name: /Give money back/ }).check();
    await shot(cashier, "refund");
    await cashier.keyboard.press("Escape");
  },

  async "bill preview shows who is already billed"() {
    await go(accountant, "billing");
    await button(accountant, "Send bills to a grade").click();
    await accountant.getByRole("dialog").getByLabel("Grade").selectOption({ index: 1 });
    await label(accountant, "Which payment").selectOption({ index: 1 });
    await button(accountant, "Next: check the list").click();
    await accountant.getByText("Already billed").first().waitFor();
    await shot(accountant, "bill");
  },
  async "discount for one student"() {
    await go(manager, "concessions");
    await button(manager, "New discount").click();
    await label(manager, "Student").fill("S005");
    await manager.getByRole("button", { name: /S005/ }).click();
    await label(manager, "Kind of discount").selectOption("sibling");
    await manager.getByLabel("Percent", { exact: true }).fill("10");
    await label(manager, "Reason").fill("Brother in Grade 3");
    await button(manager, "Send for approval").click();
    await toast(manager, "Sent for approval");
  },
};
const last = {
  async "search and alerts work from any page"() {
    await go(manager, "budgets");
    await manager.getByRole("searchbox", { name: "Search for a student" }).fill("S005");
    await manager.getByRole("search").getByRole("button", { name: /S005/ }).click();
    await manager.waitForURL(/collection\?student=/);
    await manager.getByText("Yoon Wadi").first().waitFor();
    await manager.getByRole("searchbox", { name: "Search for a student" }).fill("S006");
    await manager.getByRole("search").getByRole("button", { name: /S006/ }).click();
    await manager.locator("main").getByText("Min Khant").first().waitFor();
    await manager.getByRole("button", { name: /^Things to do/ }).click();
    await manager.getByRole("link", { name: /students are late/ }).click();
    await manager.waitForURL(/outstanding/);
    await go(manager, "");
    await manager.getByRole("button", { name: "20 Dec 2026, bills are due" }).click();
    await manager.getByText("Unpaid and due").waitFor();
  },
  async "Excel: a list is downloaded, and a file is checked, corrected and saved once"() {
    await go(accountant, "excel");
    const get = async (click) => { const [file] = await Promise.all([accountant.waitForEvent("download"), click()]); assert.match(file.suggestedFilename(), /\.xlsx$/); return file; };
    await get(() => accountant.getByRole("link", { name: /Everything in one Excel file/ }).click());
    await get(() => accountant.getByRole("link", { name: "Payments", exact: true }).click());
    await button(accountant, "Add data").click();
    await get(() => accountant.getByRole("link", { name: "Get the Excel form" }).click());
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(new Date());
    const csv = (code) => ({ name: "payments.csv", mimeType: "text/csv", buffer: Buffer.from(`Student ID,Date,Amount,Paid by\nS006,${day},1500,Cash office\n${code},${day},2500,Cash office\n`) });
    const input = accountant.locator("input[type=file]");
    await input.setInputFiles(csv("S999"));
    await accountant.getByText("1 row needs fixing", { exact: false }).waitFor();
    assert.equal(await accountant.getByRole("button", { name: /^Save/ }).count(), 0);
    await accountant.screenshot({ path: `${SHOTS}/flow-excel-error.png`, fullPage: true });
    await input.setInputFiles(csv("S007"));
    await button(accountant, "Save 2 rows").click();
    await accountant.getByText("2 rows saved").waitFor();
    await shot(accountant, "excel-saved");
    await button(accountant, "Add another file").click();
    await input.setInputFiles(csv("S007"));
    await accountant.getByText("There is nothing to save", { exact: false }).waitFor();
    await go(accountant, "billing");
    await get(() => accountant.getByRole("link", { name: "Open this list in Excel" }).click());
  },
  async "language switch stays after a reload, and sign out works"() {
    await go(cashier, "reports");
    await button(cashier, "မြန်မာ").click();
    await cashier.getByRole("heading", { name: "အစီရင်ခံစာများ", exact: true }).waitFor();
    await cashier.reload();
    await cashier.getByRole("heading", { name: "အစီရင်ခံစာများ", exact: true }).waitFor();
    assert.equal(await cashier.getAttribute("html", "lang"), "my");
    await button(cashier, "ထွက်ရန်").click();
    await cashier.waitForURL(`${BASE}/login`);
    await cashier.goto(`${BASE}/finance`);
    await cashier.waitForURL(`${BASE}/login`);
  },
};
let failed = 0;
for (const group of [flows, second, third, last])
  await Promise.all(Object.entries(group).map(async ([name, run]) => {
    try { await run(); console.log("ok   ", name); } catch (error) { failed++; console.log("FAIL ", name, "\n", String(error).slice(0, 700)); }
  }));
const problems = [admin, manager, accountant, cashier].flatMap((p) => p.problems);
if (problems.length) { failed++; console.log(problems.join("\n")); }
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(failed ? 1 : 0);
