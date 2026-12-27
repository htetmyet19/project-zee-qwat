// Admin slice 4 (Finance oversight) end to end: the school admin approves and
// rejects Finance requests on /admin/finance, reads the money and the reports,
// uses the page on a phone, and a school without Finance gets a calm state.
// Needs both dev servers running on fresh demo data (python manage.py
// seed_finance, which runs seed_demo first; see the root README, "Run locally").
//
// Safe to run again and again on the same database:
// - the manager makes two event budgets dated 2090 (Finance's overlap check
//   skips event budgets, and 2090 keeps them out of this month's reports and
//   the budget in force today), named with this run's RUN number;
// - `afterEach` rejects through the API any of the two still waiting, from a
//   fresh window signed in as the demo admin, so a failed or timed-out run
//   leaves nothing for the next one. A failed cleanup is logged and never hides
//   the flow's own error. Finance has no delete for budgets, so each run leaves
//   one approved and one rejected "E2E" event budget;
// - demo accounts always sign in with the correct password, so the login
//   lockout (5 failures per email + IP) is never tripped;
// - the other tests only read.

import { type Browser, expect, type Page, test } from "@playwright/test";

const PASSWORD = "Demo-pass-2026";
const MANAGER = "manager@demo.zeeqwat.test";
const DEMO_ADMIN = "admin@demo.zeeqwat.test";
const E2E_ADMIN = "admin@e2e.zeeqwat.test";
const RUN = Date.now().toString().slice(-6);

// A hung click or fill fails in 10 s instead of running to the test timeout.
test.use({ actionTimeout: 10_000 });

// The budgets the flow test made. Kept here, not in the test, so `afterEach`
// can clean up even after a timeout (when the test's own code stops midway).
const createdBudgets: number[] = [];

test.afterEach(async ({ browser }) => {
  // Before the windows close: cleanup opens its own window in the same browser.
  await rejectLeftoverBudgets(browser);
  await Promise.all(browser.contexts().map((context) => context.close()));
});

/** A new window of its own, in English whatever language the demo user prefers. */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: test.info().project.use.baseURL }]);
  return context.newPage();
}

/** Signs in with the right password from `loginPath` and waits for `landing`. */
async function signIn(page: Page, email: string, landing: string, loginPath = "/login") {
  await page.goto(loginPath);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL((url) => url.pathname === landing);
}

/** No horizontal page scroll: wide content scrolls inside its own box. */
function fitsWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

/** Finance's API as the signed-in user, with the CSRF token from the cookie on POSTs. */
function api(page: Page) {
  async function token() {
    const cookies = await page.context().cookies();
    return cookies.find((cookie) => cookie.name === "csrftoken")?.value ?? "";
  }
  return {
    get: (path: string) => page.request.get(`/api/finance/${path}`),
    post: async (path: string, data: unknown) =>
      page.request.post(`/api/finance/${path}`, { data, headers: { "X-CSRFToken": await token() } }),
  };
}

type Budget = { id: number; status: string; approval: { needs: string | null; note: string } };

/** Rejects, as the demo admin, any budget the flow made that is still waiting. Logs failures, never throws. */
async function rejectLeftoverBudgets(browser: Browser) {
  const ids = createdBudgets.splice(0);
  if (ids.length === 0) return;
  try {
    const page = await newPage(browser);
    await signIn(page, DEMO_ADMIN, "/admin");
    for (const id of ids) {
      const current = await api(page).get(`budgets/${id}/`);
      if (!current.ok()) {
        console.warn(`Cleanup: budget ${id} answered ${current.status()}: ${await current.text()}`);
        continue;
      }
      if (((await current.json()) as Budget).status !== "submitted") continue;
      const answer = await api(page).post(`approvals/budget/${id}/reject/`, { note: `E2E cleanup ${RUN}` });
      if (!answer.ok()) console.warn(`Cleanup: budget ${id} answered ${answer.status()}: ${await answer.text()}`);
    }
  } catch (error) {
    console.warn(`Cleanup failed: ${String(error)}`);
  }
}

test("admin approves and rejects Finance requests in Oversight", async ({ browser }) => {
  // Two sign-ins, two decisions and four API checks: more than the default 30 s on a cold server.
  test.setTimeout(90_000);
  // 1–2. The manager sends two event budgets to the school admin.
  const manager = await newPage(browser);
  await signIn(manager, MANAGER, "/finance", "/login?next=%2Ffinance");
  const lookups = await api(manager).get("lookups/");
  expect(lookups.status()).toBe(200);
  const category: number = (await lookups.json()).expense_categories[0].id;
  for (const name of [`E2E approve ${RUN}`, `E2E reject ${RUN}`]) {
    const answer = await api(manager).post("budgets/", {
      name_en: name,
      name_my: `E2E ဘတ်ဂျက် ${RUN}`,
      kind: "event",
      start: "2090-01-01",
      end: "2090-01-31",
      lines: [{ category, amount: "50000" }],
    });
    expect(answer.status(), await answer.text()).toBe(201);
    const budget = (await answer.json()) as Budget;
    createdBudgets.push(budget.id);
    expect(budget.status).toBe("submitted");
    expect(budget.approval.needs).toBe("admin");
  }
  const [approveId, rejectId] = createdBudgets;

  // 3. The dashboard card shows a number and leads to Finance oversight.
  const page = await newPage(browser);
  await signIn(page, DEMO_ADMIN, "/admin");
  const card = page.getByRole("link", { name: /Finance approvals waiting/ });
  await expect(card.locator("dd")).toHaveText(/^\d[\d,]*\+?$/);
  await card.click();
  await expect(page).toHaveURL((url) => url.pathname === "/admin/finance");

  // 4. Approve the first budget from its dialog.
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/finance/approvals/")) posts.push(request.url());
  });
  await page.getByLabel("Type", { exact: true }).selectOption({ label: "Budget" });
  const approveRow = page.getByRole("row", { name: new RegExp(`Budget · E2E approve ${RUN}`) });
  await expect(approveRow.getByText("Needs you")).toBeVisible();
  await approveRow.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`E2E approve ${RUN}`, { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText("Event", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "50,000", exact: true }).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: `Approved: Budget · E2E approve ${RUN}.` })).toBeVisible();
  await expect(approveRow).toHaveCount(0);

  // 5. Finance has it as approved.
  const approvedAnswer = await api(page).get(`budgets/${approveId}/`);
  expect(approvedAnswer.status(), await approvedAnswer.text()).toBe(200);
  const approved = (await approvedAnswer.json()) as Budget;
  expect(approved.status).toBe("approved");

  // 6. Rejecting needs a reason; nothing is sent without one.
  const rejectRow = page.getByRole("row", { name: new RegExp(`Budget · E2E reject ${RUN}`) });
  await rejectRow.click();
  await dialog.getByRole("button", { name: "Reject", exact: true }).click();
  const sentBefore = posts.length;
  await dialog.getByRole("button", { name: "Reject request" }).click();
  await expect(dialog.getByText("Write the reason for rejecting.")).toBeVisible();
  expect(posts.length).toBe(sentBefore);
  await dialog.getByLabel("Reason for rejecting").fill(`Not needed (E2E ${RUN})`);
  await dialog.getByRole("button", { name: "Reject request" }).click();
  await expect(dialog).toBeHidden();
  await expect(rejectRow).toHaveCount(0);

  // 7. Finance has it as rejected, with the reason.
  const rejectedAnswer = await api(page).get(`budgets/${rejectId}/`);
  expect(rejectedAnswer.status(), await rejectedAnswer.text()).toBe(200);
  const rejected = (await rejectedAnswer.json()) as Budget;
  expect(rejected.status).toBe("rejected");
  expect(rejected.approval.note).toBe(`Not needed (E2E ${RUN})`);
});

test("money and reports show the demo school's figures", async ({ browser }) => {
  const page = await newPage(browser);
  await signIn(page, DEMO_ADMIN, "/admin");
  await page.goto("/admin/finance");

  await page.getByRole("tab", { name: "Money" }).click();
  await expect(page.getByRole("row", { name: /School bank account/ })).toContainText(/\d/);
  await expect(page.getByRole("row", { name: /KBZPay/ })).toContainText(/\d/);
  await expect(page.getByText("Budget in force today")).toBeVisible();

  await page.getByRole("tab", { name: "Reports" }).click();
  await page.getByLabel("Report", { exact: true }).selectOption({ label: "Trial balance" });
  await expect(page.getByRole("cell", { name: "Cash office" }).first()).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^trial-balance-\d{4}-\d{2}-\d{2}\.xlsx$/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Finance oversight fits a phone", async ({ browser }) => {
    const page = await newPage(browser);
    await signIn(page, DEMO_ADMIN, "/admin");
    const card = page.getByRole("link", { name: /Finance approvals waiting/ });
    await expect(card).toBeVisible();
    await expect(card.locator("dd")).toHaveText(/^\d[\d,]*\+?$/);
    expect(await fitsWidth(page)).toBe(true);

    await page.goto("/admin/finance");
    const main = page.getByRole("main");

    // Approvals: the list (or its empty state) is loaded.
    await page.getByRole("tab", { name: "Approvals" }).click();
    await expect(page.getByLabel("Type", { exact: true })).toBeVisible();
    await expect(main.locator("[aria-busy=true]")).toHaveCount(0);
    expect(await fitsWidth(page)).toBe(true);
    const rows = main.locator("tbody tr[tabindex='0']");
    if ((await rows.count()) > 0) {
      await rows.first().click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeLessThanOrEqual(390);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }

    await page.getByRole("tab", { name: "Money" }).click();
    await expect(page.getByText("Budget in force today")).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);

    await page.getByRole("tab", { name: "Reports" }).click();
    await expect(page.getByRole("link", { name: "Download Excel" })).toBeVisible();
    await expect(main.getByRole("table").or(main.getByText("Nothing was recorded in these dates.")).first()).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
  });
});

test("a school without Finance sees a calm state", async ({ browser }) => {
  const page = await newPage(browser);
  await signIn(page, E2E_ADMIN, "/admin");
  await expect(page.getByRole("link", { name: /Finance approvals waiting/ })).toContainText("Finance isn't set up yet");

  await page.goto("/admin/finance");
  const main = page.getByRole("main");
  for (const tab of ["Approvals", "Money", "Reports"]) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByRole("tabpanel").getByText("Finance isn't set up for this school yet")).toBeVisible();
    await expect(main.getByRole("alert")).toHaveCount(0);
  }
});
