import { expect, test } from "@playwright/test";

import my from "../messages/my.json";
import { signIn, switchToBurmese } from "./helpers";

test("search finds a student, a class, homework and a task, and opens each one", async ({ page }) => {
  await signIn(page);
  const open = page.getByRole("banner").getByRole("button", { name: "Search" });
  const box = page.getByRole("searchbox", { name: "Search" });

  // Before typing it lists what a teacher can do.
  await open.click();
  await expect(box).toBeFocused();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Ask for leave" })).toBeVisible();

  await box.fill("hnin ei");
  await page
    .getByRole("dialog")
    .getByRole("link", { name: /Hnin Ei/ })
    .click();
  await expect(page.getByRole("heading", { level: 2, name: /Hnin Ei/ })).toBeVisible();

  // Searching again from the same page must change the student.
  await open.click();
  await box.fill("နှင်းအိ aye"); // no such student
  await expect(page.getByText("Nothing found. Try a shorter word.")).toBeVisible();
  await box.fill("DEMO-၀၀၀၁");
  await box.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: /Aye Chan/ })).toBeVisible();

  await open.click();
  await box.fill("5b");
  await page
    .getByRole("dialog")
    .getByRole("link", { name: /Grade 5 \(B\)\s*Take attendance/ })
    .click();
  await expect(page.getByRole("heading", { level: 2, name: /^Grade 5 \(B\) · / })).toBeVisible();

  await open.click();
  await box.fill("weekend");
  await page
    .getByRole("dialog")
    .getByRole("link", { name: /My weekend/ })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "My weekend" })).toBeVisible();

  await open.click();
  await box.fill("sick");
  await box.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Leave" })).toBeVisible();
});

test("search never offers another school's students", async ({ page }) => {
  await signIn(page, "teacher1@north.zeeqwat.test");
  await page.getByRole("banner").getByRole("button", { name: "Search" }).click();
  await page.getByRole("searchbox").fill("DEMO-0001");
  await expect(page.getByText("Nothing found. Try a shorter word.")).toBeVisible();
});

test("search works in Burmese on a phone, and the bell opens notifications", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page);
  await switchToBurmese(page);
  await page.getByRole("banner").getByRole("button", { name: my.faculty.search.open }).click();
  await page.getByRole("searchbox").fill("ခွင့်");
  await page.getByRole("dialog").getByRole("link", { name: my.faculty.search.tasks.leave }).click();
  await expect(page.getByRole("heading", { level: 1, name: my.faculty.leave.title })).toBeVisible();

  await page.getByRole("banner").getByRole("link", { name: /အသစ်/ }).click();
  await expect(page.getByRole("heading", { name: my.faculty.announcements.tabs.history })).toBeVisible();
});
