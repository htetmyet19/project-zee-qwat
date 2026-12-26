// Part 1 (foundation) end to end: login, route protection, role portals,
// logout, the admin sidebar and the shared top bar. Needs both dev servers running and the
// seed_demo accounts loaded (see the root README, "Run locally").
//
// Every sign-in below uses the correct password on the first try. The one
// wrong-password test uses a fresh, non-existent email each run, so repeated
// runs never trip the login lockout (5 failures per email + IP) on a real
// demo account.

import { expect, type Page, test } from "@playwright/test";

const PASSWORD = "Demo-pass-2026";
const ADMIN_EMAIL = "admin@demo.zeeqwat.test";

/** Passes when the page is at `pathname`, ignoring any query string. */
function atPath(pathname: string) {
  return (url: URL) => url.pathname === pathname;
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
  { email: "student1@demo.zeeqwat.test", portal: "/students", title: "Students portal" },
  { email: "parent1@demo.zeeqwat.test", portal: "/parents", title: "Parents portal" },
];

test.describe("each role lands on its portal", () => {
  for (const { email, portal, title } of ROLE_PORTALS) {
    test(`${email} lands on ${portal}`, async ({ page }) => {
      await signIn(page, email);

      await expect(page).toHaveURL(atPath(portal));
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      // Every portal renders inside the shared layout: sidebar with its home item.
      const home = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home" });
      await expect(home).toHaveAttribute("aria-current", "page");
    });
  }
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
  const crumbs = banner.getByRole("navigation", { name: "Breadcrumb" }).getByRole("listitem");
  await expect(crumbs).toHaveText(["Admin", "/Dashboard"]);
  await expect(crumbs.last().getByText("Dashboard")).toHaveAttribute("aria-current", "page");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Users" }).click();
  await expect(page).toHaveURL(atPath("/admin/users"));
  await expect(crumbs).toHaveText(["Admin", "/Users"]);

  // Search is visible but disabled, and says why.
  const search = banner.getByRole("searchbox", { name: "Search" });
  await expect(search).toBeDisabled();
  await expect(search).toHaveAccessibleDescription("Search arrives with user management.");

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
  await expect(menu.getByRole("menuitemradio", { name: /မြန်မာ/ })).toHaveAttribute("aria-disabled", "true");
  await expect(menu.getByRole("menuitem", { name: "Log out" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(profile).toBeFocused();
});
