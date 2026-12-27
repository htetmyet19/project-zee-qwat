// The main jobs of the Finance clerk, cashier and manager. The school admin does not
// open this portal: approvals of the admin go through the API, as the Admin portal will do.
// The tests change data: run them on fresh demo data (python manage.py seed_finance).

import { type Browser, type BrowserContextOptions, expect, type Page, test } from "@playwright/test";

type User = "finance" | "cashier" | "manager";
const PASSWORD = "Demo-pass-2026";
const PICTURE = {
  name: "bill.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
};

/** A new window. The tests read the English texts, whatever language the demo users prefer. */
async function newPage(browser: Browser, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext(options);
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: test.info().project.use.baseURL }]);
  return context.newPage();
}

const sessions = new Map<User, BrowserContextOptions["storageState"]>();

/** A window of one user. Each user signs in once, so the tests stay far from the login limit. */
async function as(browser: Browser, user: User, path: string): Promise<Page> {
  const page = await newPage(browser, sessions.has(user) ? { storageState: sessions.get(user) } : {});
  if (!sessions.has(user)) {
    await page.goto("/login?next=%2Ffinance");
    await page.getByLabel("Email").fill(`${user}@demo.zeeqwat.test`);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/finance");
    sessions.set(user, await page.context().storageState());
  }
  await page.goto(`/finance/${path}`);
  return page;
}

const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).or(page.getByRole("tab", { name, exact: true })).or(page.getByRole("menuitem", { name, exact: true })).first().click();
const field = (page: Page, name: string) => page.getByLabel(name).last();
const toast = (page: Page, text: string) => expect(page.locator("[aria-live=assertive]").getByText(text)).toBeVisible();
const dialog = (page: Page) => page.getByRole("dialog");

async function approveFirst(page: Page) {
  await press(page, "Approve");
  await press(page, "Yes, approve");
  await toast(page, "Approved");
}

/** The school admin approves the first waiting item of this kind through the API. */
async function approveAsAdmin(browser: Browser, kind: string) {
  const page = await newPage(browser);
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@demo.zeeqwat.test");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin");
  await page.goto("/finance/expenses");
  await expect(page).toHaveURL(/\/admin$/);

  const waiting: { kind: string; id: number; needs: string }[] = await (await page.request.get("/api/finance/approvals/")).json();
  const item = waiting.find((row) => row.kind === kind && row.needs === "admin");
  expect(item).toBeDefined();
  const token = (await page.context().cookies()).find((cookie) => cookie.name === "csrftoken")?.value ?? "";
  const answer = await page.request.post(`/api/finance/approvals/${kind}/${item!.id}/approve/`, { data: {}, headers: { "X-CSRFToken": token } });
  expect(await answer.json()).toEqual({ id: item!.id, status: "approved" });
}

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test("cash payment with Burmese digits, then a printed receipt in both languages", async ({ browser }) => {
  const page = await as(browser, "cashier", "collection");
  await field(page, "Find the student").fill("DPS-0005");
  await page.getByRole("button", { name: /DPS-0005/ }).click();
  await field(page, "Amount received").fill("၁၀၀၀၀");
  await expect(field(page, "Amount received")).toHaveValue("10,000");
  await page.getByRole("radio", { name: "Cash office" }).check();
  await page.getByRole("button", { name: /^Take payment and make receipt/ }).click();
  await expect(page.getByText("Payment received")).toBeVisible();
  const [paper] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("link", { name: "Print receipt" }).click()]);
  await expect(paper.getByText("Amount received")).toBeVisible();
  await press(paper, "မြန်မာ");
  await expect(paper.getByText("လက်ခံရရှိငွေ")).toBeVisible();
});

test("a transfer is checked by another person", async ({ browser }) => {
  const page = await as(browser, "finance", "collection?tab=check");
  await press(page, "Money arrived");
  await toast(page, "The receipt is ready");
  await press(page, "Not found");
  await dialog(page).getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Fill in this field")).toBeVisible();
  await field(page, "Reason").fill("Not in the account");
  await dialog(page).getByRole("button", { name: "Reject" }).click();
  await toast(page, "The transfer was rejected");
});

test("a refund is approved and paid back", async ({ browser }) => {
  const page = await as(browser, "manager", "refunds");
  await approveFirst(page);
  await press(page, "Pay back");
  await dialog(page).getByRole("radio", { name: "Cash office" }).check();
  await dialog(page).getByRole("button", { name: "Pay", exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText("Done").first()).toBeVisible();
});

test("an over-budget expense goes to the admin, is paid, and has a voucher", async ({ browser }) => {
  await approveAsAdmin(browser, "expense");
  const page = await as(browser, "manager", "expenses");
  await press(page, "Pay");
  await dialog(page).getByRole("radio", { name: "School bank account" }).check();
  await dialog(page).getByRole("button", { name: "Pay", exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await press(page, "Paid");
  const [voucher] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("link", { name: "Print voucher" }).first().click()]);
  await expect(voucher.getByText("Amount paid")).toBeVisible();
});

test("a new expense with a picture of the bill", async ({ browser }) => {
  const page = await as(browser, "cashier", "expenses");
  await press(page, "New expense");
  await field(page, "Kind of expense").selectOption({ index: 1 });
  await field(page, "What is it for").fill("Light bulbs");
  await field(page, "Amount (Ks)").fill("15000");
  await page.locator("input[type=file]").setInputFiles(PICTURE);
  await press(page, "Send for approval");
  await toast(page, "Sent for approval");
  await expect(page.getByText("Light bulbs")).toBeVisible();
});

test("a cash count with a difference asks why, and an open month stays open", async ({ browser }) => {
  const page = await as(browser, "manager", "reconciliation");
  await press(page, "Count Cash office");
  await field(page, "Cash you counted").fill("1000");
  await expect(page.getByText(/less than there should be/)).toBeVisible();
  await press(page, "Send for approval");
  await expect(dialog(page).getByText("Fill in this field")).toBeVisible();
  await page.goto("/finance/ledger");
  await press(page, "Close a month");
  await press(page, "Close this month");
  await expect(page.getByText("The period has not ended yet.")).toBeVisible();
});

test("a new fee structure starts as a copy", async ({ browser }) => {
  const page = await as(browser, "manager", "fees");
  await page.getByRole("button", { name: "Copy and change" }).first().click();
  await press(page, "Submit for approval");
  await toast(page, "Sent to the school admin");
});

test("from who still owes to a payment for that student", async ({ browser }) => {
  const page = await as(browser, "manager", "outstanding");
  const name = await page.locator("tbody tr").first().locator("td button").first().innerText();
  await press(page, "Calls and notes");
  await dialog(page).getByLabel("Add a note about a call").fill("They will come on Monday");
  await press(page, "Add");
  await toast(page, "Note saved");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await page.getByRole("link", { name: "Take payment" }).first().click();
  await page.waitForURL(/collection\?student=/);
  await page.getByRole("button", { name: /^All of it/ }).click();
  await expect(page.getByRole("main")).toContainText(name);
  await expect(field(page, "Amount received")).not.toHaveValue("");
  await page.getByRole("button", { name: /^Take payment and make receipt/ }).click();
  await expect(page.getByText("Fill in this field")).toBeVisible();
  await expect(page.getByText("Payment received")).toBeHidden();
});

test("the bill preview shows who already has a bill", async ({ browser }) => {
  const page = await as(browser, "finance", "billing");
  await press(page, "Send bills to a grade");
  await dialog(page).getByLabel("Grade").selectOption({ index: 1 });
  await field(page, "Which payment").selectOption({ index: 1 });
  await press(page, "Next: check the list");
  await expect(page.getByText("Already billed").first()).toBeVisible();
});

test("a discount for one student", async ({ browser }) => {
  const page = await as(browser, "manager", "concessions");
  await press(page, "New discount");
  await field(page, "Student").fill("DPS-0005");
  await page.getByRole("button", { name: /DPS-0005/ }).click();
  await field(page, "Kind of discount").selectOption("sibling");
  await page.getByLabel("Percent", { exact: true }).fill("10");
  await field(page, "Reason").fill("Brother in the school");
  await press(page, "Send for approval");
  await toast(page, "Sent for approval");
});

test("Excel: lists are downloaded; a file is checked, corrected and saved once", async ({ browser }) => {
  const page = await as(browser, "finance", "excel");
  const download = async (name: string | RegExp) => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name }).first().click()]);
    expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  };
  await download(/Everything in one Excel file/);
  await press(page, "Add data");
  await download("Get the Excel form");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(new Date());
  const csv = (code: string) => ({ name: "payments.csv", mimeType: "text/csv", buffer: Buffer.from(`Student ID,Date,Amount,Paid by\nDPS-0006,${day},1500,Cash office\n${code},${day},2500,Cash office\n`) });
  const input = page.locator("input[type=file]");
  await input.setInputFiles(csv("S999"));
  await expect(page.getByText(/Rows that need fixing: 1/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
  await input.setInputFiles(csv("DPS-0007"));
  await press(page, "Save rows: 2");
  await expect(page.getByText("Rows saved: 2")).toBeVisible();
  await press(page, "Add another file");
  await input.setInputFiles(csv("DPS-0007"));
  await expect(page.getByText(/There is nothing to save/)).toBeVisible();
});

test("a button that needs more says what is missing", async ({ browser }) => {
  const page = await as(browser, "finance", "collection");
  const saved: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") saved.push(r.url()); });
  await field(page, "Find the student").fill("DPS-0005");
  await page.getByRole("main").getByRole("button", { name: /DPS-0005/ }).click();
  await press(page, "Take payment and make receipt");
  await expect(page.getByText("Fill in this field")).toHaveCount(1);
  await field(page, "Amount received").fill("1000");
  await page.getByRole("button", { name: /^Take payment and make receipt/ }).click();
  await expect(page.getByRole("group", { name: "Money went to" }).getByText("Fill in this field")).toBeVisible();
  await page.goto("/finance/billing?do=bill");
  await press(page, "Next: check the list");
  await expect(dialog(page).getByText("Fill in this field")).toBeVisible();
  await page.goto("/finance/reconciliation");
  await press(page, "Count Cash office");
  await press(page, "Send for approval");
  await expect(dialog(page).getByText("Fill in this field")).toBeVisible();
  expect(saved).toEqual([]);
});

test("the dashboard finds a student and shows the calendar", async ({ browser }) => {
  const page = await as(browser, "cashier", "");
  await page.getByRole("button", { name: /20 Dec 2026, bills are due/ }).click();
  await expect(page.getByText("Unpaid and due")).toBeVisible();
  await page.getByRole("main").getByLabel("Find a student").fill("DPS-0005");
  await page.getByRole("button", { name: /DPS-0005/ }).click();
  await page.waitForURL(/collection\?student=/);
  await expect(page.getByLabel("Amount received")).toBeVisible();
});

test("the clerk lands on the dashboard; pages that are not built yet say so", async ({ browser }) => {
  const page = await as(browser, "finance", "");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Main navigation" });
  await expect(menu.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("School bank account")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Record an expense" }).click();
  await expect(dialog(page).getByText("Picture of the bill")).toBeVisible();
  await page.goto("/finance");
  await menu.getByRole("link", { name: /^Salaries/ }).click();
  await expect(page.getByRole("heading", { name: "Salaries" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Coming soon")).toBeVisible();
});

test("the manager approves from the dashboard", async ({ browser }) => {
  const page = await as(browser, "manager", "");
  await approveFirst(page);
});

test("the clerk plans a budget and sends it to the admin", async ({ browser }) => {
  const page = await as(browser, "finance", "budgets");
  await press(page, "New budget");
  await field(page, "Burmese name").fill("ပွဲတော်");
  await field(page, "English name").fill("Sports day");
  await dialog(page).getByLabel("Type").selectOption("event");
  await field(page, "From").fill("2026-12-01");
  await field(page, "Until").fill("2026-12-31");
  await dialog(page).getByLabel("Category").selectOption({ index: 1 });
  await dialog(page).getByLabel("Amount").fill("၅၀၀၀၀");
  await press(page, "Submit for approval");
  await toast(page, "Sent to the school admin");
});

test("a record in the account book needs equal sides", async ({ browser }) => {
  const page = await as(browser, "finance", "ledger");
  await press(page, "Write a record");
  await dialog(page).getByLabel("What happened").fill("Donation");
  await dialog(page).getByLabel("Account").nth(0).selectOption({ label: "1000 Cash office" });
  await dialog(page).getByLabel("Debit").nth(0).fill("5000");
  await dialog(page).getByLabel("Account").nth(1).selectOption({ label: "4040 Other fee income" });
  await dialog(page).getByLabel("Credit").nth(1).fill("4000");
  await press(page, "Send for approval");
  await expect(dialog(page).getByText("Debits and credits must be equal.")).toBeVisible();
  await dialog(page).getByLabel("Credit").nth(1).fill("5000");
  await press(page, "Send for approval");
  await toast(page, "Sent for approval");
});

test("a report opens and is saved as an Excel file", async ({ browser }) => {
  const page = await as(browser, "finance", "reports");
  await press(page, "This year");
  await page.getByRole("button", { name: /^Income and spending/ }).click();
  await expect(page.getByRole("cell", { name: "Other fee income" })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Excel", exact: true }).click()]);
  expect(file.suggestedFilename()).toMatch(/^income-.*\.xlsx$/);
});

test("the cashier does not see office pages in the menu", async ({ browser }) => {
  const page = await as(browser, "cashier", "");
  const menu = page.getByRole("navigation", { name: "Main navigation" });
  await expect(menu.getByRole("link", { name: "Expenses" })).toBeVisible();
  for (const name of ["Budget", "Discounts", "Account book"]) await expect(menu.getByRole("link", { name })).toHaveCount(0);
  await expect(page.getByText("Money spent")).toHaveCount(0);
});

test("KBZPay, AYA Pay and QR code: added in Settings and shown to the family", async ({ browser }) => {
  const manager = await as(browser, "manager", "settings");
  await press(manager, "Payment methods");
  await press(manager, "Add a payment method");
  await expect(dialog(manager).getByRole("radio", { name: "KBZPay" })).toHaveCount(0); // it is already in use
  await dialog(manager).getByRole("radio", { name: "WavePay" }).check();
  await field(manager, "Account or phone number").fill("09 777");
  await dialog(manager).getByLabel("Picture of the QR code").setInputFiles(PICTURE);
  await press(manager, "Save");
  const row = manager.getByRole("row", { name: /WavePay/ });
  await expect(row.getByRole("img", { name: "QR code of WavePay" })).toBeVisible();
  await row.getByRole("button", { name: "Change" }).click();
  await field(manager, "Account or phone number").fill("09 888");
  await press(manager, "Save");
  await expect(row).toContainText("09 888");

  const page = await as(browser, "cashier", "collection");
  await field(page, "Find the student").fill("DPS-0005");
  await page.getByRole("main").getByRole("button", { name: /DPS-0005/ }).click();
  await field(page, "Amount received").fill("1000");
  await page.getByRole("radio", { name: "AYA Pay" }).check();
  await expect(page.getByRole("img", { name: "QR code of AYA Pay" })).toBeVisible();
  await page.getByRole("radio", { name: "QR code (MMQR)" }).check();
  await expect(page.getByRole("img", { name: "QR code of QR code (MMQR)" })).toBeVisible();
  await field(page, "Transfer number").fill("E2E-QR-1");
  await page.getByRole("button", { name: /^Record transfer/ }).click();
  await expect(page.getByText("Another person must check")).toBeVisible();
});

// In three groups: opening every page in one test can run out of time on a slow computer.
const PHONE_PAGES = {
  "daily work": ["", "collection", "collection?tab=list", "outstanding", "billing", "concessions"],
  "money out": ["refunds", "fees", "excel", "expenses", "budgets", "reconciliation"],
  office: ["reports", "ledger", "settings", "profile", "payroll"],
};
for (const [group, paths] of Object.entries(PHONE_PAGES)) {
  test(`no page is wider than a phone: ${group}`, async ({ browser }) => {
    const page = await as(browser, "manager", "");
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of paths) {
      await page.goto(`/finance/${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Loading", { exact: false })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
    }
  });
}
