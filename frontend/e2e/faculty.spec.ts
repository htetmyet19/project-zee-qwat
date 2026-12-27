// The Faculty portal on sample data (pull request 1). Needs the same dev
// servers and seed_demo accounts as foundation.spec.ts. The sample data lives
// in memory, so every full page load starts the demo again.

import { expect, type Locator, type Page, test } from "@playwright/test";

import { FACULTY_NAV } from "../app/faculty/_lib/nav";
import en from "../messages/en.json";
import my from "../messages/my.json";

const WAITING = en.faculty.status.pending;
let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("request", (request) => request.url().includes("/api/teacher/") && problems.push(request.url()));

  await page.goto("/login");
  await page.getByLabel("Email").fill("teacher1@demo.zeeqwat.test");
  await page.getByLabel("Password").fill("Demo-pass-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/faculty$/);
});

test.afterEach(() => {
  expect(problems, "console errors, or requests to a Faculty backend").toEqual([]);
});

async function open(page: Page, item: string) {
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: item, exact: true }).click();
}

/** Picks an option by its visible text in a labelled select. */
async function choose(scope: Page | Locator, label: string, option: string | RegExp) {
  const select = scope.getByLabel(label);
  const value = await select.getByRole("option", { name: option }).first().getAttribute("value");
  await select.selectOption(value);
}

async function switchToBurmese(page: Page) {
  await page.getByRole("button", { name: /^Account menu for / }).click();
  await page.getByRole("menuitemradio", { name: "မြန်မာ" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "my");
}

const row = (page: Page, text: string) => page.getByRole("main").getByRole("listitem").filter({ hasText: text });

/** Opens a class from today's lessons on Home. */
async function takeAttendance(page: Page, className: string) {
  const lesson = row(page, className).filter({ hasText: "Period" }).first();
  await lesson.getByRole("link", { name: "Take attendance" }).click();
}

for (const language of ["en", "my"] as const) {
  test(`all 13 components and Home open from the sidebar (${language})`, async ({ page }) => {
    test.slow(); // opens 14 pages
    if (language === "my") {
      await switchToBurmese(page);
    }
    const nav = page.getByRole("complementary").getByRole("navigation");
    await expect(nav.getByRole("link")).toHaveCount(14);
    for (const { href, key } of FACULTY_NAV) {
      await nav.locator(`a[href="${href}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(main.locator(".animate-spin")).toHaveCount(0);
      await expect(main.getByRole("alert"), key).toHaveCount(0);
      await expect(main).not.toContainText(/faculty\.\w+/); // an untranslated key
      await expect(main).toContainText((language === "en" ? en : my).faculty.sampleData);
    }
  });
}

test("attendance: mark, submit, lock and ask for a correction", async ({ page }) => {
  await takeAttendance(page, "Grade 11 (A)");
  const students = page
    .getByRole("main")
    .getByRole("group")
    .filter({ has: page.getByRole("radio") });
  await expect(students).toHaveCount(8);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Submit attendance" });
  await expect(submit).toBeDisabled();
  await students.first().getByText("Late", { exact: true }).click();
  await expect(page.getByText("7 still to mark")).toBeVisible();
  await page.getByRole("button", { name: "Mark the rest present" }).click();
  await submit.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(submit).toBeFocused(); // not back at the top of the page
  await submit.click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit attendance" }).click();
  await expect(page.getByText(/^Submitted by Daw Hnin Wai/)).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);

  await page.getByRole("button", { name: "Request a correction" }).click();
  const dialog = page.getByRole("dialog", { name: "Request a correction" });
  await dialog.getByRole("group").first().getByText("Excused", { exact: true }).click();
  await dialog.getByLabel("Reason").fill("Parent phoned the office");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText(/Your correction is waiting for the school office/)).toBeVisible();
  await expect(row(page, "Aung Myat").first()).toContainText("Late"); // the original stays

  await open(page, "Home");
  await expect(page.getByRole("link", { name: /Attendance.*1 of 3 classes submitted/ })).toBeVisible();
});

test("attendance: works with the keyboard, and marks survive a language switch", async ({ page }) => {
  await takeAttendance(page, "Grade 10 (A)");
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(page.getByText("6 still to mark")).toBeVisible();
  await switchToBurmese(page);
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
});

test("marks: checks, Burmese digits, zero, absence, draft, submit, correction", async ({ page }) => {
  await open(page, "Exam marks");
  await page
    .getByRole("link", { name: /^Grade 10 \(B\) · Mathematics/ })
    .first()
    .click();
  await expect(page.getByText(/Out of 40, pass 16/)).toBeVisible(); // rules come from the exam
  const marks = page.getByRole("main").getByRole("textbox");
  await expect(marks).toHaveCount(8);
  await marks.nth(0).fill("၃၅.၅");
  await marks.nth(1).fill("0");
  await marks.nth(2).fill("41");
  await page.getByRole("checkbox").nth(3).check();
  await expect(marks.nth(3)).toBeDisabled();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("The highest is 40.")).toBeVisible();
  await expect(marks.nth(2)).toBeFocused();

  await marks.nth(2).fill("28");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/^Draft saved/)).toBeVisible();
  await expect(marks.nth(0)).toHaveValue("35.5");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(marks.nth(4)).toBeFocused(); // the first blank mark
  for (const index of [4, 5, 6, 7]) {
    await marks.nth(index).fill(String(20 + index));
  }
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText(/The school office is reviewing these marks/)).toBeVisible();
  await expect(marks).toHaveCount(0);

  await page.getByRole("button", { name: "Request a correction" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").nth(1).fill("10");
  await dialog.getByLabel("Reason").fill("Page 2 was not counted");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText(/: 0 → 10$/)).toBeVisible();
});

test("homework: draft, publish, then check and return a student's work", async ({ page }) => {
  await open(page, "Homework");
  await page.getByRole("button", { name: "Give homework" }).click();
  const form = page.getByRole("dialog", { name: "Give homework" });
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByText("Fill this in.")).toHaveCount(5);
  await choose(form, "Class and subject", "Grade 10 (A) · Mathematics");
  await form.getByLabel("Title").fill("Sets, page 25");
  await form.getByLabel("Instructions").fill("Do questions 1 to 5.");
  await form.getByLabel("Due date and time").fill("2027-01-08T09:00");
  await form.getByLabel("Highest possible score").fill("၂၀");
  await form.getByRole("button", { name: "Save draft" }).click();
  await row(page, "Sets, page 25").getByRole("link").click();
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("heading", { name: "Student work" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  await page.getByRole("link", { name: "← All homework" }).click();
  await expect(row(page, "Straight lines")).toContainText("4 to check");
  await row(page, "Straight lines").getByRole("link").click();
  await row(page, "To check").first().getByRole("button", { name: "Check work" }).click();
  const grade = page.getByRole("dialog");
  await grade.getByLabel(/^Score/).fill("9999");
  await grade.getByRole("button", { name: "Return to student" }).click();
  await expect(grade.getByText(/^The highest is 20/)).toBeVisible();
  await grade.getByLabel(/^Score/).fill("၁၈");
  await grade.getByLabel(/^Feedback/).fill("Clear answers");
  await grade.getByRole("button", { name: "Return to student" }).click();
  await expect(page.getByText("Clear answers")).toBeVisible();
  await page.getByRole("link", { name: "← All homework" }).click();
  await expect(row(page, "Straight lines")).toContainText("3 to check");
});

test("requests, announcements and messages wait for the school office", async ({ page }) => {
  await open(page, "Leave");
  await page.getByRole("button", { name: "Request leave" }).click();
  const form = page.getByRole("dialog");
  await choose(form, "Type of leave", "Medical leave");
  await form.getByLabel("First day").fill("2027-01-20");
  await form.getByLabel("Last day").fill("2027-01-19");
  await form.getByLabel("Supporting document").setInputFiles({
    name: "ဆေးလက်မှတ်.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%fictional\n"),
  });
  await form.getByLabel("Reason").fill("Clinic appointment");
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(form.getByText("The last day is before the first day.")).toBeVisible();
  await form.getByLabel("Last day").fill("2027-01-21");
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(row(page, "Clinic appointment")).toContainText(WAITING);
  await expect(row(page, "Clinic appointment")).toContainText("ဆေးလက်မှတ်.pdf");
  await expect(row(page, "Clinic appointment").getByRole("link")).toHaveCount(0); // nothing to download

  await open(page, "Announcements");
  await page.getByRole("button", { name: "New announcement" }).click();
  await choose(form, "Class", "Grade 10 (B)");
  await form.getByLabel("Title").fill("Bring a ruler");
  await form.getByLabel("Message").fill("For Thursday's lesson.");
  await form.getByRole("button", { name: "Save draft" }).click();
  await row(page, "Bring a ruler").getByRole("button", { name: "Send to the school office" }).click();
  await form.getByRole("button", { name: "Send to the school office" }).click();
  await expect(row(page, "Bring a ruler")).toContainText(WAITING);

  await open(page, "Messages");
  await page.getByRole("button", { name: "New message" }).click();
  await form.getByLabel("Send to").selectOption("guardian");
  await choose(form, "Student", /^Su Myat Noe/);
  await choose(form, "Guardian", /^U Tun Tun/);
  await form.getByLabel("Subject").fill("Practice at home");
  await form.getByLabel("Message").fill("Two problems each evening, please.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Two problems each evening, please.")).toBeVisible();
  await expect(page.getByText(WAITING).first()).toBeVisible();
});

test("search on Home finds students and tasks in both languages", async ({ page }) => {
  const main = page.getByRole("main");
  const box = page.getByRole("searchbox");
  await main.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Ask for leave" })).toBeVisible();
  await box.fill("aung myat");
  await box.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: /Aung Myat/ })).toBeVisible();

  await open(page, "Home");
  await switchToBurmese(page);
  await main.getByRole("button", { name: my.faculty.search.open }).click();
  await box.fill("ခွင့်");
  await page.getByRole("dialog").getByRole("link", { name: my.faculty.search.tasks.leave }).click();
  await expect(page.getByRole("heading", { level: 1, name: my.faculty.leave.title })).toBeVisible();
});

test("a wrong date in the address opens today", async ({ page }) => {
  for (const name of ["timetable", "attendance"]) {
    await page.goto(`/faculty/${name}?date=abc`);
    await expect(page.getByRole("main").getByText("Wednesday, 30 December").first()).toBeVisible();
  }
});

test("settings: password and sign-ins say coming soon, and there is no pretend form", async ({ page }) => {
  await open(page, "Settings");
  await expect(page.getByRole("main").getByText(en.comingSoon.badge)).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  // The box changes once the save starts, so click it and wait (uncheck() looks too early).
  const announcements = page.getByRole("checkbox", { name: "Announcements" });
  await announcements.click();
  await expect(announcements).not.toBeChecked();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.getByRole("button", { name: "မြန်မာ" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(my.faculty.settings.title);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("the menu opens every page, nothing scrolls sideways, and controls are easy to tap", async ({ page }) => {
    test.slow(); // opens 14 pages
    await switchToBurmese(page);
    for (const { key, href } of FACULTY_NAV) {
      await page.getByRole("button", { name: my.layout.menu.open }).click();
      await page.getByRole("dialog").locator(`a[href="${href}"]`).click();
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(main.locator(".animate-spin")).toHaveCount(0);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways, key).toBeLessThanOrEqual(0);
      const small = await main
        .locator("button:visible, select:visible, input:not([type=radio]):not([type=checkbox]):visible")
        .evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().height < 44).length);
      expect(small, key).toBe(0);
    }
  });
});
