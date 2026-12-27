// Part 1 (foundation) end to end: login, route protection, role portals,
// logout, the admin sidebar, the shared top bar, switching to Burmese, the
// phone-sized shell and the global return to login when the session expires.
// Needs both dev servers running and the seed_demo accounts loaded (see the
// root README, "Run locally").
//
// Every sign-in below uses the correct password on the first try. The one
// wrong-password test uses a fresh, non-existent email each run, so repeated
// runs never trip the login lockout (5 failures per email + IP) on a real
// demo account.

import { expect, type Page, test } from "@playwright/test";

import my from "../messages/my.json";

const PASSWORD = "Demo-pass-2026";
const ADMIN_EMAIL = "admin@demo.zeeqwat.test";

/** Passes when the page is at `pathname`, ignoring any query string. */
function atPath(pathname: string) {
  return (url: URL) => url.pathname === pathname;
}

/** Checks the breadcrumb's crumb texts (ignoring the aria-hidden "/" separators). */
async function expectBreadcrumb(page: Page, portal: string, current: string) {
  // The breadcrumb is the only navigation landmark in the top bar.
  const breadcrumb = page.getByRole("banner").getByRole("navigation");
  const crumbs = breadcrumb.getByRole("listitem");
  await expect(crumbs).toHaveCount(2);
  await expect(crumbs.first()).toHaveText(portal);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(current);
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("signed-out visit to /admin goes to login", async ({ page }) => {
  await page.goto("/admin");

  await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("next") === "/admin");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("admin logs in and sees the dashboard", async ({ page }) => {
  await signIn(page, ADMIN_EMAIL);

  await expect(page).toHaveURL(atPath("/admin"));
  // The dashboard shows the admin's school (the profile menu lists it too).
  await expect(page.getByRole("main").getByText("Demo Private School")).toBeVisible();
});

const ROLE_PORTALS = [
  { email: "finance@demo.zeeqwat.test", portal: "/finance", title: "Finance portal" },
  { email: "teacher1@demo.zeeqwat.test", portal: "/faculty", title: "Faculty portal" },
  { email: "student1@demo.zeeqwat.test", portal: "/students", title: "Hello, Aung Myat" },
];

test.describe("each role lands on its portal", () => {
  for (const { email, portal, title } of ROLE_PORTALS) {
    test(`${email} lands on ${portal}`, async ({ page }) => {
      await signIn(page, email);

      await expect(page).toHaveURL(atPath(portal));
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      // Every portal renders inside the shared layout: sidebar with its home item.
      const home = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home", exact: true });
      await expect(home).toHaveAttribute("aria-current", "page");
    });
  }
});

test("parent1@demo.zeeqwat.test lands on their first child's dashboard", async ({ page }) => {
  await signIn(page, "parent1@demo.zeeqwat.test");

  // /parents opens the first linked child: /parents/<childId>.
  await expect(page).toHaveURL((url) => /^\/parents\/[^/]+$/.test(url.pathname));
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const links = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link");
  await expect(links).toHaveText(["Dashboard", "Attendance", "Fees"]);
  await expect(links.first()).toHaveAttribute("aria-current", "page");
});

test("faculty opening /admin is sent to /faculty", async ({ page }) => {
  await signIn(page, "teacher1@demo.zeeqwat.test");
  await expect(page).toHaveURL(atPath("/faculty"));

  await page.goto("/admin");

  await expect(page).toHaveURL(atPath("/faculty"));
  await expect(page.getByRole("heading", { name: "Faculty portal" })).toBeVisible();
});

test("wrong password shows the error", async ({ page }) => {
  await signIn(page, `nobody-${Date.now()}@demo.zeeqwat.test`, "not-the-password");

  // Scoped to main: Next.js adds its own (empty) role="alert" route announcer.
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Invalid email or password.");
  await expect(page).toHaveURL(atPath("/login"));
});

test("log out returns to login", async ({ page }) => {
  await signIn(page, ADMIN_EMAIL);
  await expect(page).toHaveURL(atPath("/admin"));

  // Log out lives in the profile menu.
  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();

  await expect(page).toHaveURL(atPath("/login"));
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  // The session is really gone: the portal now asks for a login again.
  await page.goto("/admin");
  await expect(page).toHaveURL(atPath("/login"));
});

test("sidebar lists 14 items and unbuilt ones show Coming soon", async ({ page }) => {
  await signIn(page, ADMIN_EMAIL);
  await expect(page).toHaveURL(atPath("/admin"));

  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const links = nav.getByRole("link");
  await expect(links).toHaveCount(14);
  await expect(links.nth(0)).toHaveAccessibleName("Dashboard");
  await expect(links.nth(1)).toHaveAccessibleName("Users");

  // The 12 unbuilt sections carry a "Soon" tag and open the Coming soon page.
  const unbuilt = links.filter({ hasText: /Soon$/ });
  await expect(unbuilt).toHaveCount(12);

  for (let i = 0; i < 12; i++) {
    const link = unbuilt.nth(i);
    const section = (await link.innerText()).replace(/Soon$/, "").trim();
    const href = await link.getAttribute("href");

    await link.click();

    await expect(page).toHaveURL(atPath(href!));
    await expect(link).toHaveAttribute("aria-current", "page");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: section })).toBeVisible();
    await expect(main.getByText("Coming soon", { exact: true })).toBeVisible();
  }
});

test("top bar shows breadcrumb, disabled search, empty notifications and profile menu", async ({ page }) => {
  await signIn(page, ADMIN_EMAIL);
  await expect(page).toHaveURL(atPath("/admin"));
  const banner = page.getByRole("banner");

  // Breadcrumb: portal name, then the active section; the last item is the current page.
  await expect(banner.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
  await expectBreadcrumb(page, "Admin", "Dashboard");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Users" }).click();
  await expect(page).toHaveURL(atPath("/admin/users"));
  await expectBreadcrumb(page, "Admin", "Users");

  // Search is visible but disabled, and says why.
  const search = banner.getByRole("searchbox", { name: "Search" });
  await expect(search).toBeDisabled();
  await expect(search).toHaveAccessibleDescription("Search across the app is coming soon.");

  // Notifications: an honest empty state; Escape closes it and returns focus to the bell.
  const bell = banner.getByRole("button", { name: "Notifications" });
  await bell.click();
  const notifications = page.getByRole("dialog", { name: "Notifications" });
  await expect(notifications.getByText("No notifications yet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notifications).toBeHidden();
  await expect(bell).toBeFocused();

  // Profile menu opens from the keyboard and lists the user, school, language and Log out.
  const profile = banner.getByRole("button", { name: /^Account menu for / });
  await profile.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu.getByText(ADMIN_EMAIL)).toBeVisible();
  await expect(menu.getByText("School admin")).toBeVisible();
  await expect(menu.getByText("Demo Private School")).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: "English" })).toHaveAttribute("aria-checked", "true");
  await expect(menu.getByRole("group", { name: "Language" })).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: "မြန်မာ" })).toHaveAttribute("aria-checked", "false");
  await expect(menu.getByRole("menuitem", { name: "Log out" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(profile).toBeFocused();
});

test("login page can switch to Burmese", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "မြန်မာ" }).click();

  await expect(page.getByRole("heading", { name: my.login.title })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "my");
  const burmese = page.getByRole("group", { name: my.language.label }).getByRole("button", { name: "မြန်မာ" });
  await expect(burmese).toHaveAttribute("aria-pressed", "true");
  // The choice is remembered across a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: my.login.title })).toBeVisible();
});

test("profile menu switches language for signed-in users", async ({ page, context }) => {
  await signIn(page, ADMIN_EMAIL);
  await expect(page).toHaveURL(atPath("/admin"));

  await page.getByRole("button", { name: /^Account menu for / }).click();
  await page.getByRole("menuitemradio", { name: "မြန်မာ" }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "my");
  await expectBreadcrumb(page, my.admin.portalName, my.nav.dashboard);
  const nav = page.getByRole("navigation", { name: my.layout.mainNav });
  await expect(nav.getByRole("link").nth(1)).toHaveAccessibleName(my.nav.users);

  // Back to English from the (now Burmese) menu.
  await page.getByRole("button", { name: new RegExp(`^${my.layout.profile.triggerFor.replace("{name}", ".+")}$`) }).click();
  const english = page.getByRole("menuitemradio", { name: "English" });
  await expect(page.getByRole("menuitemradio", { name: "မြန်မာ" })).toHaveAttribute("aria-checked", "true");
  await english.click();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expectBreadcrumb(page, "Admin", "Dashboard");
  await context.clearCookies({ name: "NEXT_LOCALE" });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("portal shell works on a phone-sized screen", async ({ page }) => {
    await signIn(page, ADMIN_EMAIL);
    await expect(page).toHaveURL(atPath("/admin"));
    const banner = page.getByRole("banner");

    // No horizontal page scroll.
    const fitsWidth = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fitsWidth()).toBe(true);

    // The sidebar is hidden; the menu button opens the same nav in a sheet.
    const mainNav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(mainNav).toBeHidden();
    const menuButton = banner.getByRole("button", { name: "Open menu" });
    await expect(menuButton).toHaveCSS("height", "40px");
    await menuButton.click();
    const sheet = page.getByRole("dialog", { name: "Admin" });
    await expect(sheet.getByText("ZeeQwat")).toBeVisible();
    await expect(mainNav.getByRole("link")).toHaveCount(14);

    // Navigating from the sheet goes there and closes the sheet.
    await mainNav.getByRole("link", { name: "Users" }).click();
    await expect(page).toHaveURL(atPath("/admin/users"));
    await expect(sheet).toBeHidden();
    await expect(banner.locator('[aria-current="page"]')).toHaveText("Users");
    expect(await fitsWidth()).toBe(true);

    // The sheet closes from its translated close button too.
    await menuButton.click();
    await sheet.getByRole("button", { name: "Close menu" }).click();
    await expect(sheet).toBeHidden();

    // Bell and profile menu stay reachable.
    await banner.getByRole("button", { name: "Notifications" }).click();
    await expect(page.getByRole("dialog", { name: "Notifications" }).getByText("No notifications yet")).toBeVisible();
    await page.keyboard.press("Escape");
    await banner.getByRole("button", { name: /^Account menu for / }).click();
    await expect(page.getByRole("menu").getByRole("menuitem", { name: "Log out" })).toBeVisible();
    await page.keyboard.press("Escape");
  });
});

test("expired session returns to login", async ({ page, context }) => {
  await signIn(page, ADMIN_EMAIL);
  await expect(page).toHaveURL(atPath("/admin"));
  // Wait until the client has hydrated and its own ["me"] fetch has finished,
  // so the refetch below isn't merged into a request sent while signed in.
  await expect(page.getByRole("button", { name: /^Account menu for / })).toBeVisible();
  await page.waitForLoadState("networkidle");

  // The session ends behind the app's back (expired, or ended elsewhere).
  await context.clearCookies({ name: "sessionid" });

  // Returning to the tab makes TanStack Query refetch the (stale) ["me"] query
  // in the browser. It now gets 401, and the global handler sends the user to
  // login, remembering where they were.
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(
    (url) => url.pathname === "/login" && url.searchParams.get("next") === "/admin",
  );
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});
