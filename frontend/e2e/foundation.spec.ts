// Part 1 (foundation) end to end: login, route protection, role portals,
// logout and the admin sidebar. Needs both dev servers running and the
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
  // The school name is shown in the header (and again on the dashboard).
  await expect(page.getByRole("banner").getByText("Demo Private School")).toBeVisible();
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

  await page.getByRole("button", { name: "Log out" }).click();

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
