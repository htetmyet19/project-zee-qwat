// Admin slice 7 (school settings) end to end: the admin edits the school
// profile and the school rules, the values survive a reload, the dashboard
// header shows the new name, and the save is in the audit log; then the page
// on a phone.
// Needs both dev servers running and the seed_demo accounts loaded (see the
// root README, "Run locally").
//
// Safe to run again and again on the same database:
// - it edits only the E2E Test School (admin@e2e.zeeqwat.test), never Demo
//   Private School, so the people using the demo data never see it;
// - the new values carry this run's RUN number, and a `test.afterEach` hook
//   puts the school back to a blank profile and the defaults (the state the
//   seed leaves it in). A failed restore is a soft failure: it never hides the
//   test's own error;
// - the demo account always signs in with the correct password, so the login
//   lockout (5 failures per email + IP) is never tripped;
// - the phone test only reads.

import { expect, type Page, test } from "@playwright/test";

const PASSWORD = "Demo-pass-2026";
const E2E_ADMIN = "admin@e2e.zeeqwat.test";
const RUN = Date.now().toString().slice(-6);

/** The E2E Test School as seed_demo leaves it: blank profile, default rules. */
const E2E_DEFAULTS = {
  name: "E2E Test School",
  name_my: "",
  address_en: "",
  address_my: "",
  phone: "",
  email: "",
  attendance_mode: "day",
  school_week: "mon_fri",
};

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

/**
 * The API as the signed-in user: same session as the page, with the CSRF
 * token from the `csrftoken` cookie on every request.
 */
function api(page: Page) {
  async function headers() {
    const cookies = await page.context().cookies();
    const token = cookies.find((cookie) => cookie.name === "csrftoken")?.value ?? "";
    return { "X-CSRFToken": token };
  }
  return {
    get: async (path: string) => page.request.fetch(path, { method: "GET", headers: await headers() }),
    patch: async (path: string, data: unknown) =>
      page.request.fetch(path, { method: "PATCH", data, headers: await headers() }),
  };
}

type AuditEntry = { action: string; changes: Record<string, [unknown, unknown]> };

/** Set once the edit test is signed in; the afterEach hook then restores the school. */
let restoreSchool = false;

test.afterEach(async ({ page }) => {
  if (!restoreSchool) return;
  restoreSchool = false;
  try {
    const response = await api(page).patch("/api/admin/school-settings/", E2E_DEFAULTS);
    expect.soft(response.status(), `restoring the E2E Test School: ${await response.text()}`).toBe(200);
  } catch (error) {
    // Reported after the test's own error, never instead of it.
    expect.soft(String(error), "restoring the E2E Test School failed").toBe("");
  }
});

test("admin edits the school profile and rules", async ({ page }) => {
  // Five page loads and two saves: allow more than the default 30 s.
  test.setTimeout(90_000);
  const englishName = `E2E School ${RUN}`;
  const burmeseName = `E2E ကျောင်း ${RUN}`;
  const phone = `09 ${RUN}`;

  await signIn(page, E2E_ADMIN);
  restoreSchool = true;
  const main = page.getByRole("main");

  // 1. The sidebar's Settings link is built (no "Soon" tag) and opens the page.
  const sidebar = page.getByRole("navigation", { name: "Main navigation" });
  const settingsLink = sidebar.getByRole("link", { name: "Settings" });
  await expect(settingsLink).toHaveText("Settings");
  await expect(settingsLink).not.toContainText("Soon");
  await settingsLink.click();
  await expect(page).toHaveURL(atPath("/admin/settings"));
  await expect(main.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

  // 2. The profile card saves the names and the phone.
  await main.getByLabel("School name (English)").fill(englishName);
  await main.getByLabel("School name (Burmese)").fill(burmeseName);
  await main.getByLabel("Phone").fill(phone);
  await main.getByRole("button", { name: "Save profile" }).click();
  await expect(main.getByText("School profile saved.")).toBeVisible();

  // 3. The rules card saves the week; "Per period" stays locked.
  await expect(main.getByLabel("Per period")).toBeDisabled();
  await main.getByLabel("Monday to Saturday").check();
  await main.getByRole("button", { name: "Save rules" }).click();
  await expect(main.getByText("School rules saved.")).toBeVisible();
  await expect(main.getByLabel("Per period")).toBeDisabled();

  // 4. A reload shows the saved values.
  await page.reload();
  await expect(main.getByLabel("School name (English)")).toHaveValue(englishName);
  await expect(main.getByLabel("School name (Burmese)")).toHaveValue(burmeseName);
  await expect(main.getByLabel("Phone")).toHaveValue(phone);
  await expect(main.getByLabel("Monday to Saturday")).toBeChecked();
  await expect(main.getByLabel("Once a day")).toBeChecked();

  // 5. The dashboard header reads the refreshed `me`: the new English name.
  await page.goto("/admin");
  await expect(main.getByText(englishName, { exact: true })).toBeVisible();

  // 6. The audit log, filtered by the URL, lists the save first.
  await page.goto("/admin/audit-log?action=school_settings.updated");
  await expect(main.getByRole("heading", { name: "Audit log" })).toBeVisible();
  await expect(main.getByRole("combobox", { name: "Action" })).toHaveText("School settings updated");
  const newest = main.getByRole("row").nth(1);
  await expect(newest).toContainText("School settings updated");

  // 7. The newest entry records the week change as [before, after].
  const response = await api(page).get("/api/admin/audit-logs/?action=school_settings.updated");
  expect(response.status(), await response.text()).toBe(200);
  const entries = ((await response.json()) as { results: AuditEntry[] }).results;
  expect(entries[0].action).toBe("school_settings.updated");
  expect(entries[0].changes.school_week).toEqual(["mon_fri", "mon_sat"]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("school settings fit a phone", async ({ page }) => {
    await signIn(page, E2E_ADMIN);
    await page.goto("/admin/settings");
    const main = page.getByRole("main");
    const saveProfile = main.getByRole("button", { name: "Save profile" });
    await expect(saveProfile).toBeVisible();

    // No horizontal page scroll.
    expect(await fitsWidth(page)).toBe(true);

    // The attendance radios stack: "Per period" starts below "Once a day".
    const onceADay = await main.locator("label").filter({ hasText: "Once a day" }).boundingBox();
    const perPeriod = await main.locator("label").filter({ hasText: "Per period" }).boundingBox();
    expect(onceADay).not.toBeNull();
    expect(perPeriod).not.toBeNull();
    expect(perPeriod!.y).toBeGreaterThanOrEqual(onceADay!.y + onceADay!.height);

    // The Save button sits inside the screen's width.
    const button = await saveProfile.boundingBox();
    expect(button).not.toBeNull();
    expect(button!.x).toBeGreaterThanOrEqual(0);
    expect(button!.x + button!.width).toBeLessThanOrEqual(390);
  });
});
