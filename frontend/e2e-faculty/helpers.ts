import { execFileSync } from "node:child_process";

import { expect, type Locator, type Page } from "@playwright/test";

import { BACKEND_ENV, PYTHON } from "../playwright.faculty.config";

export const TEACHER = "teacher1@demo.zeeqwat.test";

export async function signIn(page: Page, email = TEACHER) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Demo-pass-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/faculty$/);
}

export async function open(page: Page, item: string) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: item, exact: true })
    .click();
}

/** Opens a page and picks an option by its visible text in a labelled select. */
export async function choose(scope: Page | Locator, label: string | RegExp, option: string | RegExp) {
  const select = scope.getByLabel(label);
  const value = await select.getByRole("option", { name: option }).first().getAttribute("value");
  await select.selectOption(value);
}

/** Switches language from the shared profile menu, which keeps the page mounted. */
export async function switchToBurmese(page: Page) {
  await page.getByRole("button", { name: /^Account menu for / }).click();
  await page.getByRole("menuitemradio", { name: "မြန်မာ" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "my");
}

/** Plays Admin's part with the development command. There is no Faculty screen for it. */
export function admin(...args: string[]): string {
  return execFileSync(PYTHON, ["../backend/manage.py", "dev_admin", ...args], {
    env: { ...process.env, ...BACKEND_ENV, PYTHONIOENCODING: "utf-8" },
    encoding: "utf8",
  });
}
