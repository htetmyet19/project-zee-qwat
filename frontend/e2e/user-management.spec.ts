// Part 2 (user management) end to end: creating a user, their one-time
// activation link, deactivation, search, the audit log, dashboard counts,
// school isolation, password reset and the phone-sized users list.
// Needs both dev servers running and the seed_demo accounts loaded (see the
// root README, "Run locally").
//
// Safe to run again and again on the same database:
// - every test creates its own users with unique emails and only ever changes
//   those; the seeded demo accounts are never edited, deactivated or reset;
// - demo accounts always sign in with the correct password, so the login
//   lockout (5 failures per email + IP) is never tripped on them;
// - counts are checked as "at least", since earlier runs add users.

import { type Browser, expect, type Page, test } from "@playwright/test";

const DEMO_PASSWORD = "Demo-pass-2026";
const NEW_PASSWORD = "E2e-pass-2026!";
const ADMIN_EMAIL = "admin@demo.zeeqwat.test";
const NORTH_ADMIN_EMAIL = "admin@north.zeeqwat.test";

type CreatedUser = { email: string; fullName: string; link: string };

/** Passes when the page is at `pathname`, ignoring any query string. */
function atPath(pathname: string) {
  return (url: URL) => url.pathname === pathname;
}

function uniqueSuffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function signInAsAdmin(page: Page, email = ADMIN_EMAIL) {
  await signIn(page, email);
  await expect(page).toHaveURL(atPath("/admin"));
}

/** Creates a faculty user from the Users page and returns the one-time link shown in the modal. */
async function createFacultyUser(page: Page): Promise<CreatedUser> {
  const suffix = uniqueSuffix();
  const user = { email: `e2e-${suffix}@demo.zeeqwat.test`, fullName: `E2E Teacher ${suffix}` };

  await page.goto("/admin/users");
  await page.getByRole("main").getByRole("button", { name: "Create user" }).click();
  const form = page.getByRole("dialog", { name: "Create user" });
  await form.getByLabel("Full name").fill(user.fullName);
  await form.getByLabel("Email").fill(user.email);
  await form.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Faculty", exact: true }).click();
  await form.getByRole("button", { name: "Create user" }).click();

  const created = page.getByRole("dialog", { name: "User created" });
  await expect(created).toContainText(user.email);
  await expect(created.getByText("This link is shown only once. Share it with the user.")).toBeVisible();
  const link = await created.getByLabel("Activation link").inputValue();
  expect(link).toMatch(/\/activate\?uid=[^&]+&token=.+/);
  await created.getByRole("button", { name: "Done" }).click();
  await expect(created).toBeHidden();
  return { ...user, link };
}

/** Opens `link` signed out (a fresh browser context) and submits a new password there. */
async function submitActivation(browser: Browser, link: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByLabel("Confirm password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Set password" }).click();
  return { context, page };
}

const INVALID_LINK = "This link is invalid or has expired. Ask your school admin for a new one.";

async function expectInvalidLink(page: Page) {
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(INVALID_LINK);
  await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
}

/** Finds the user through the Users page search and opens their page. */
async function openUser(page: Page, user: CreatedUser) {
  await page.goto("/admin/users");
  await page.getByRole("searchbox", { name: "Search users" }).fill(user.email);
  // Wait for the debounced search to apply before clicking. (Clicking within
  // its 300 ms pause is a known race: the late URL update cancels the navigation.)
  await expect(page).toHaveURL((url) => url.searchParams.get("search") === user.email);
  await expect(page.getByRole("main").getByRole("row").filter({ hasText: user.email })).toHaveCount(1);
  await expect(page.getByRole("main").getByRole("row")).toHaveCount(2); // header + the user
  await page.getByRole("main").getByRole("link", { name: user.fullName }).click();
  await expect(page.getByRole("main").getByRole("heading", { name: user.fullName })).toBeVisible();
}

/** Signs in on a fresh, signed-out context. */
async function signInElsewhere(browser: Browser, email: string, password: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email, password);
  return { context, page };
}

test("admin creates a user who activates and logs in", async ({ page, browser }) => {
  await signInAsAdmin(page);
  const user = await createFacultyUser(page);

  const { context, page: newcomer } = await submitActivation(browser, user.link);
  await expect(newcomer.getByRole("heading", { name: "Your account is ready" })).toBeVisible();
  await newcomer.getByRole("link", { name: "Go to sign in" }).click();
  await expect(newcomer).toHaveURL(atPath("/login"));
  await newcomer.getByLabel("Email").fill(user.email);
  await newcomer.getByLabel("Password").fill(NEW_PASSWORD);
  await newcomer.getByRole("button", { name: "Sign in" }).click();

  await expect(newcomer).toHaveURL(atPath("/faculty"));
  await expect(newcomer.getByRole("heading", { name: "Faculty portal" })).toBeVisible();
  await context.close();
});

test("deactivated user cannot log in", async ({ page, browser }) => {
  await signInAsAdmin(page);
  const user = await createFacultyUser(page);
  const activation = await submitActivation(browser, user.link);
  await expect(activation.page.getByRole("heading", { name: "Your account is ready" })).toBeVisible();
  await activation.context.close();

  await openUser(page, user);
  await page.getByRole("main").getByRole("button", { name: "Deactivate" }).click();
  const confirm = page.getByRole("dialog", { name: `Deactivate ${user.fullName}?` });
  await confirm.getByRole("button", { name: "Deactivate" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("main").getByRole("button", { name: "Activate" })).toBeVisible();

  // The right password no longer works, and the message gives nothing away.
  const { context, page: login } = await signInElsewhere(browser, user.email, NEW_PASSWORD);
  await expect(login.getByRole("main").getByRole("alert")).toHaveText("Invalid email or password.");
  await expect(login).toHaveURL(atPath("/login"));
  await context.close();
});

test("admin search finds the user and the audit log shows the creation", async ({ page }) => {
  await signInAsAdmin(page);
  const user = await createFacultyUser(page);
  const main = page.getByRole("main");

  // Search (debounced, kept in the URL) finds exactly the new user.
  await openUser(page, user);

  // Rename them, so the creation entry can only show the current name if the
  // API names the target (its own changes hold the old name).
  const renamed = `${user.fullName} Renamed`;
  await main.getByLabel("Full name").fill(renamed);
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByText("Changes saved.")).toBeVisible();

  await page.goto("/admin/users");
  await main.getByRole("link", { name: "Audit log" }).click();
  await expect(page).toHaveURL(atPath("/admin/audit-log"));
  await expect(main.getByRole("heading", { name: "Audit log" })).toBeVisible();
  // Filed under Users: Users stays highlighted and the breadcrumb names both.
  const sidebar = page.getByRole("navigation", { name: "Main navigation" });
  await expect(sidebar.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
  const crumbs = page.getByRole("banner").getByRole("navigation", { name: "Breadcrumb" }).getByRole("listitem");
  await expect(crumbs).toHaveText(["Admin", /Users/, /Audit log/]);

  // The creation entry names the target user by their current name.
  const target = page.getByRole("link", { name: renamed, exact: true });
  const entry = main.getByRole("row").filter({ hasText: "User created" }).filter({ has: target });
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText(`Full name: — → ${user.fullName}`);
});

test("clicking a link while a search is still pending still navigates", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/users");
  const main = page.getByRole("main");

  // Well inside the 300 ms typing pause: the late search must not write
  // /admin/users back over the new page's URL.
  await main.getByRole("searchbox", { name: "Search users" }).fill("teacher");
  await main.getByRole("link", { name: "Audit log" }).click();
  await expect(page).toHaveURL(atPath("/admin/audit-log"));
  await expect(main.getByRole("heading", { name: "Audit log" })).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(atPath("/admin/audit-log"));
});

test("dashboard shows the seeded counts", async ({ page }) => {
  await signInAsAdmin(page);

  const count = async (label: string) => {
    const value = page.getByRole("main").locator("dl", { hasText: label }).locator("dd");
    await expect(value).toHaveText(/^\d+$/);
    return Number(await value.innerText());
  };
  // seed_demo enrols 20 students in the current year and makes 4 teachers;
  // earlier runs may have added more.
  expect(await count("Total students")).toBeGreaterThanOrEqual(20);
  expect(await count("Total teachers")).toBeGreaterThanOrEqual(4);
  expect(await count("Total staff")).toBeGreaterThanOrEqual(1);
});

test("north admin cannot see demo users", async ({ page }) => {
  await signInAsAdmin(page, NORTH_ADMIN_EMAIL);
  await page.goto("/admin/users");
  const main = page.getByRole("main");
  await page.getByRole("searchbox", { name: "Search users" }).fill("student1");

  await expect(page).toHaveURL((url) => url.searchParams.get("search") === "student1");
  await expect(main.getByText("No users found")).toBeVisible();
  await expect(main.getByText(/@demo\.zeeqwat\.test/)).toHaveCount(0);
});

test("reset password shows a new link once and the old link stops working", async ({ page, browser }) => {
  await signInAsAdmin(page);
  const user = await createFacultyUser(page);
  await openUser(page, user);

  await page.getByRole("main").getByRole("button", { name: "Reset password" }).click();
  await page
    .getByRole("dialog", { name: `Reset ${user.fullName}'s password?` })
    .getByRole("button", { name: "Reset password" })
    .click();
  const done = page.getByRole("dialog", { name: "Password reset" });
  const newLink = await done.getByLabel("Activation link").inputValue();
  expect(newLink).toMatch(/\/activate\?uid=[^&]+&token=.+/);
  expect(newLink).not.toBe(user.link);
  await done.getByRole("button", { name: "Done" }).click();
  await expect(done).toBeHidden();

  // Shown once: gone after closing, and not back after a reload.
  await expect(page.getByLabel("Activation link")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("main").getByRole("heading", { name: user.fullName })).toBeVisible();
  await expect(page.getByLabel("Activation link")).toHaveCount(0);

  const old = await submitActivation(browser, user.link);
  await expectInvalidLink(old.page);
  await old.context.close();

  const fresh = await submitActivation(browser, newLink);
  await expect(fresh.page.getByRole("heading", { name: "Your account is ready" })).toBeVisible();
  await fresh.context.close();
});

test("activation page with a garbage token shows the invalid-link state", async ({ page }) => {
  await page.goto("/activate?uid=bm90LWEtdXNlcg&token=garbage-token");
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByLabel("Confirm password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Set password" }).click();
  await expectInvalidLink(page);

  // A link missing its token is rejected without asking the server.
  await page.goto("/activate?uid=bm90LWEtdXNlcg");
  await expectInvalidLink(page);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("users page works on a phone-sized screen", async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/users");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Users" })).toBeVisible();
    await expect(main.getByRole("row").nth(1)).toBeVisible();
    await expect(main.getByRole("button", { name: "Create user" })).toBeVisible();

    // No horizontal page scroll: the table scrolls inside its own box.
    const fitsWidth = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fitsWidth).toBe(true);

    await page.getByRole("searchbox", { name: "Search users" }).fill("student1");
    await expect(page).toHaveURL((url) => url.searchParams.get("search") === "student1");
    await expect(main.getByRole("row").filter({ hasText: "student1@demo.zeeqwat.test" })).toHaveCount(1);
  });
});
