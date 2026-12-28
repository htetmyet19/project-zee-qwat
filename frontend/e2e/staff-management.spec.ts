// Admin slice 6 (faculty management) end to end: staff records (one without a
// login, one filled from and linked to a login), a day of staff attendance with
// a note, the month's figures, and closing a past month; then the staff pages
// on a phone.
// Needs both dev servers running and the seed_finance accounts loaded (it runs
// seed_demo first; see the root README, "Run locally").
//
// Safe to run again and again on the same database:
// - the flow runs in the E2E Test School (admin@e2e.zeeqwat.test), never in
//   Demo Private School, so the people using the demo data never see it;
// - every name carries this run's RUN number;
// - today comes from the server (the Day sheet's date, Asia/Yangon), and the
//   month to close is the newest open one before the current month, found
//   through the API. Its 1st is always a past day, so the flow works on the 1st
//   of a month, at a weekend and on a rerun. Each run closes one more past month
//   (the driver joined on 6 January 2020, so there are years of them);
// - marks and closed months can't be deleted, so the `finally` block makes the
//   run's staff records inactive (they leave later runs' Day sheets) and
//   deactivates the run's login (logins can't be deleted). A failed cleanup is
//   a soft failure: it never hides the flow's own error;
// - demo accounts always sign in with the correct password, so the login
//   lockout (5 failures per email + IP) is never tripped on them;
// - the phone test only reads.

import { type APIResponse, expect, type Page, test } from "@playwright/test";

const PASSWORD = "Demo-pass-2026";
const DEMO_ADMIN = "admin@demo.zeeqwat.test";
const E2E_ADMIN = "admin@e2e.zeeqwat.test";

/** Passes when the page is at `pathname`, ignoring any query string. */
function atPath(pathname: string) {
  return (url: URL) => url.pathname === pathname;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(atPath("/admin"));
}

/** No horizontal page scroll: wide content scrolls inside its own box. */
function fitsWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

// A hung click or fill fails in 10 s instead of running to the test timeout.
test.use({ actionTimeout: 10_000 });

type Paged<T> = { count: number; results: T[] };

/**
 * The admin API as the signed-in user: same session as the page, with the
 * CSRF token from the `csrftoken` cookie on every unsafe request.
 */
function adminApi(page: Page) {
  async function headers() {
    const cookies = await page.context().cookies();
    const token = cookies.find((cookie) => cookie.name === "csrftoken")?.value ?? "";
    return { "X-CSRFToken": token };
  }
  async function send(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, data?: unknown) {
    return page.request.fetch(`/api/admin/${path}`, { method, data, headers: await headers() });
  }
  async function json<T>(response: APIResponse): Promise<T> {
    expect(response.status(), `${response.url()}: ${await response.text()}`).toBe(200);
    return (await response.json()) as T;
  }
  return {
    send,
    get: async <T>(path: string) => json<T>(await send("GET", path)),
    list: async <T>(path: string) => (await json<Paged<T>>(await send("GET", path))).results,
  };
}

type YearMonth = { year: number; month: number };

function monthOf(day: string): YearMonth {
  return { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) };
}

function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function firstDay({ year, month }: YearMonth): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

test("school admin keeps staff records and marks and closes attendance", async ({ page }) => {
  // Two forms, two attendance saves, a close and a dozen API calls: allow more than the default 30 s.
  test.setTimeout(180_000);
  const RUN = Date.now().toString().slice(-6);
  const driverName = `E2E Driver ${RUN}`;
  const driverCode = `D-${RUN}`;
  const teacherName = `E2E Teacher ${RUN}`;
  const teacherCode = `T-${RUN}`;
  const accountEmail = `staff-${RUN}@e2e.zeeqwat.test`;
  const note = `Flat tyre ${RUN}`;

  await signIn(page, E2E_ADMIN);
  const api = adminApi(page);
  const main = page.getByRole("main");
  const marks = (name: string) => main.getByRole("group", { name: `Attendance for ${name}` });
  // `has` is matched inside each list item, so it starts from the page, not from `main`.
  const dayRow = (name: string) =>
    main.getByRole("listitem").filter({ has: page.getByRole("group", { name: `Attendance for ${name}` }) });
  const saveDay = main.getByRole("button", { name: "Save changes", exact: true });
  const savedDay = main.getByRole("status").filter({ hasText: /^Saved the attendance for / });

  try {
    // 1. Through the API: the server's today (Asia/Yangon) and a faculty login to fill from.
    const today = (await api.get<{ date: string }>("staff-attendance/day/")).date;
    const created = await api.send("POST", "users/", { email: accountEmail, full_name: teacherName, role: "faculty" });
    expect(created.status(), await created.text()).toBe(201);

    // 2. A driver without a login, joined long ago so a past month can be marked.
    await page.goto("/admin/faculty");
    await main.getByRole("button", { name: "Add staff member" }).click();
    let form = page.getByRole("dialog", { name: "Add staff member" });
    await form.getByLabel("Staff code").fill(driverCode);
    await form.getByLabel("Full name", { exact: true }).fill(driverName);
    await form.getByLabel("Position", { exact: true }).fill("Driver");
    await form.getByLabel("Staff type").selectOption({ label: "Non-teaching staff" });
    await form.getByLabel("Joined date").fill("2020-01-06");
    await form.getByLabel("Phone").fill(`09 400 ${RUN}`);
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(form).toBeHidden();
    await expect(main.getByRole("status").filter({ hasText: `Added ${driverName}.` })).toBeVisible();
    const driverStaffRow = main.getByRole("row").filter({ hasText: driverCode });
    await expect(driverStaffRow).toContainText(driverName);
    await expect(driverStaffRow).toContainText("No login");

    // 3. A teacher filled from the new login, which is linked on save.
    await main.getByRole("button", { name: "Add staff member" }).click();
    form = page.getByRole("dialog", { name: "Add staff member" });
    await form
      .getByLabel("Fill from a login")
      .selectOption({ label: `${teacherName} · ${accountEmail} · Faculty` });
    await expect(form.getByLabel("Full name", { exact: true })).toHaveValue(teacherName);
    await expect(form.getByRole("textbox", { name: "Email (optional)" })).toHaveValue(accountEmail);
    await form.getByLabel("Staff code").fill(teacherCode);
    await form.getByLabel("Position", { exact: true }).fill("Mathematics teacher");
    await form.getByLabel("Staff type").selectOption({ label: "Teaching staff" });
    await form.getByLabel("Phone").fill(`09 555 ${RUN}`);
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(form).toBeHidden();
    await expect(main.getByRole("status").filter({ hasText: `Added ${teacherName}.` })).toBeVisible();
    await expect(main.getByRole("row").filter({ hasText: teacherCode })).toContainText(`${accountEmail} · Faculty`);

    // 4. Today's Day sheet: everyone present, then the driver absent with a note.
    await main.getByRole("tab", { name: "Attendance" }).click();
    await expect(marks(driverName)).toBeVisible();
    await expect(marks(teacherName)).toBeVisible();
    await main.getByRole("button", { name: "Mark the rest present" }).click();
    await marks(driverName).getByRole("button", { name: "Absent" }).click();
    await dayRow(driverName).getByRole("button", { name: "Add note" }).click();
    await dayRow(driverName).getByLabel(`Note for ${driverName}`).fill(note);
    await saveDay.click();
    await expect(savedDay).toBeVisible();

    await page.reload();
    await expect(marks(driverName).getByRole("button", { name: "Absent" })).toHaveAttribute("aria-pressed", "true");
    await expect(dayRow(driverName).getByText(note, { exact: true })).toBeVisible();
    await expect(marks(teacherName).getByRole("button", { name: "Present" })).toHaveAttribute("aria-pressed", "true");

    // 5. The current month's figures. Columns: Name, Present, Late, Absent, On leave, Gaps.
    await main.getByRole("button", { name: "Month", exact: true }).click();
    const teacherMonthRow = main.getByRole("row").filter({ hasText: teacherName });
    const driverMonthRow = main.getByRole("row").filter({ hasText: driverName });
    await expect(teacherMonthRow.getByRole("cell")).toHaveText([teacherName, "1", "0", "0", "0", "0"]);
    const daysText = await main.getByText(/^School days marked: [0-9]+$/).textContent();
    const schoolDays = Number(daysText!.replace(/[^0-9]/g, ""));
    expect(schoolDays).toBeGreaterThanOrEqual(1);
    // Joined in 2020, marked only today: a gap on every other school day of the month.
    await expect(driverMonthRow.getByRole("cell")).toHaveText([driverName, "0", "0", "1", "0", String(schoolDays - 1)]);

    // 6. The newest open month before the current one (earlier runs closed the later ones).
    let target = shiftMonth(monthOf(today), -1);
    for (;;) {
      expect(
        target.year * 12 + target.month,
        "no open month left since the driver joined (6 January 2020): use a fresh e2e database",
      ).toBeGreaterThanOrEqual(2020 * 12 + 2);
      const view = await api.get<{ closed: boolean }>(
        `staff-attendance/month/?year=${target.year}&month=${target.month}`,
      );
      if (!view.closed) break;
      target = shiftMonth(target, -1);
    }
    const targetFirst = firstDay(target);

    // 7. Mark the driver present on its 1st, then close the month.
    await page.goto(`/admin/faculty?tab=attendance&date=${targetFirst}`);
    await marks(driverName).getByRole("button", { name: "Present" }).click();
    await saveDay.click();
    await expect(savedDay).toBeVisible();

    await page.goto(`/admin/faculty?tab=attendance&view=month&year=${target.year}&month=${target.month}`);
    await main.getByRole("button", { name: "Close month", exact: true }).click();
    const confirm = page.getByRole("dialog").filter({ hasText: "Payroll will read these figures." });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Close month", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(main.getByText("Closed", { exact: true })).toBeVisible();
    await expect(main.getByText(/^Closed by E2E Admin on /)).toBeVisible();

    // 8. The closed month's Day sheet is read-only.
    await page.goto(`/admin/faculty?tab=attendance&date=${targetFirst}`);
    await expect(main.getByText("This month is closed. Its attendance can't change.")).toBeVisible();
    await expect(marks(driverName).getByRole("button", { name: "Present" })).toBeDisabled();
    await expect(saveDay).toHaveCount(0);
  } finally {
    try {
      await cleanUpRun(page, RUN, [driverCode, teacherCode], accountEmail);
    } catch (error) {
      // Reported after the flow's own error, never instead of it.
      expect.soft(String(error), "cleaning up the E2E Test School failed").toBe("");
    }
  }
});

/**
 * Makes the run's staff records inactive (an edit that keeps the leaving date
 * empty, which a closed month allows) and deactivates the run's login. Records
 * are found by RUN with no status filter, so whatever the flow didn't get to is
 * skipped. A failure here fails the test (soft), without hiding the flow's error.
 */
async function cleanUpRun(page: Page, RUN: string, codes: string[], accountEmail: string) {
  const api = adminApi(page);
  const staff = await api.list<{ id: number; staff_code: string; is_active: boolean }>(
    `staff/?search=${encodeURIComponent(RUN)}`,
  );
  for (const member of staff.filter((item) => codes.includes(item.staff_code) && item.is_active)) {
    const response = await api.send("PATCH", `staff/${member.id}/`, { is_active: false });
    expect.soft(response.status(), `PATCH staff/${member.id}/: ${await response.text()}`).toBe(200);
  }
  const users = await api.list<{ id: number; email: string; status: string }>(
    `users/?search=${encodeURIComponent(accountEmail)}`,
  );
  for (const user of users.filter((item) => item.email === accountEmail && item.status !== "inactive")) {
    const response = await api.send("POST", `users/${user.id}/deactivate/`);
    expect.soft(response.status(), await response.text()).toBe(200);
  }
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("staff pages fit a phone", async ({ page }) => {
    await signIn(page, DEMO_ADMIN);
    const main = page.getByRole("main");

    // A seeded record's cell, not just a row: while loading, the table's one row is the spinner.
    await page.goto("/admin/faculty");
    await expect(main.getByRole("cell", { name: "T-001", exact: true })).toBeVisible();
    expect(await fitsWidth(page), "the Staff tab fits the screen").toBe(true);

    // The Day sheet: each mark button keeps its 40 px height, inside the screen, under the name.
    await main.getByRole("tab", { name: "Attendance" }).click();
    const firstRow = main
      .getByRole("listitem")
      .filter({ has: page.getByRole("group", { name: /^Attendance for / }) })
      .first();
    const group = firstRow.getByRole("group");
    await expect(group).toBeVisible();
    expect(await fitsWidth(page), "the Day sheet fits the screen").toBe(true);
    const buttons = group.getByRole("button");
    await expect(buttons).toHaveCount(4);
    const groupBox = (await group.boundingBox())!;
    const nameBox = (await firstRow.locator("> div").first().boundingBox())!;
    expect(groupBox.y, "the mark buttons sit under the name").toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
    for (let index = 0; index < 4; index += 1) {
      const box = (await buttons.nth(index).boundingBox())!;
      expect(box.height, `mark button ${index + 1} height`).toBeGreaterThanOrEqual(40);
      expect(box.x, `mark button ${index + 1} left edge`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `mark button ${index + 1} right edge`).toBeLessThanOrEqual(390);
    }

    // The Month view.
    await main.getByRole("button", { name: "Month", exact: true }).click();
    await expect(main.getByRole("cell", { name: "Daw Hnin Wai", exact: true })).toBeVisible();
    expect(await fitsWidth(page), "the Month view fits the screen").toBe(true);
  });
});
