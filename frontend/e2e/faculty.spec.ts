// The Faculty portal on the real API. The tests change data: run them on fresh
// demo data (python manage.py seed_demo, then python manage.py seed_faculty_demo).

import { expect, type Locator, type Page, test } from "@playwright/test";

import { FACULTY_NAV } from "../app/faculty/_lib/nav";
import en from "../messages/en.json";
import my from "../messages/my.json";

const WAITING = en.faculty.status.pending;
let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  // The browser itself logs a 400: that is the API refusing wrong input, which some tests do on purpose.
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("status of 400")) {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(error.message));

  await page.goto("/login");
  await page.getByLabel("Email").fill("teacher1@demo.zeeqwat.test");
  await page.getByLabel("Password").fill("Demo-pass-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/faculty$/);
});

test.afterEach(() => {
  expect(problems, "console errors").toEqual([]);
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

/** A day from now, as the API and date fields write it. */
function day(offset: number): string {
  const date = new Date(Date.now() + offset * 86_400_000);
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Yangon" });
}

const row = (page: Page, text: string) => page.getByRole("main").getByRole("listitem").filter({ hasText: text });
const students = (page: Page) =>
  page
    .getByRole("main")
    .getByRole("group")
    .filter({ has: page.getByRole("radio") });

for (const language of ["en", "my"] as const) {
  test(`all 13 components and Home open from the sidebar (${language})`, async ({ page }) => {
    test.slow(); // opens 14 pages
    if (language === "my") {
      await switchToBurmese(page);
    }
    const nav = page.getByRole("complementary").getByRole("navigation");
    await expect(nav.getByRole("link")).toHaveCount(14);
    for (const { href, key, built } of FACULTY_NAV) {
      await nav.locator(`a[href="${href}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(main.locator(".animate-spin")).toHaveCount(0);
      await expect(main.getByRole("alert"), key).toHaveCount(0);
      await expect(main).not.toContainText(/faculty\.\w+/); // an untranslated key
      if (!built) {
        await expect(main).toContainText((language === "en" ? en : my).comingSoon.badge);
      }
    }
  });
}

test("attendance: mark, submit, lock and ask for a correction", async ({ page }) => {
  await open(page, "Attendance");
  await page.getByRole("button", { name: /^Grade 2 A/ }).click();
  await expect(students(page)).toHaveCount(2);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Submit attendance" });
  await expect(submit).toBeDisabled();
  await students(page).first().getByText("Late", { exact: true }).click();
  await expect(page.getByText("1 still to mark")).toBeVisible();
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

  await page.reload(); // it is stored, not only on this screen
  await expect(row(page, "Kaung Khant").first()).toContainText("Late"); // the original stays
  await expect(page.getByRole("button", { name: /^Grade 2 A/ })).toContainText("Submitted");
});

test("attendance: works with the keyboard, and marks survive a language switch", async ({ page }) => {
  await open(page, "Attendance");
  await page.getByRole("button", { name: /^KG A/ }).click();
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(page.getByText("1 still to mark")).toBeVisible();
  await switchToBurmese(page);
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
});

test("marks: checks, Burmese digits, zero, absence, draft, submit, correction", async ({ page }) => {
  await open(page, "Exam marks");
  await page.getByRole("link", { name: "Grade 2 A · Social Studies" }).first().click();
  await expect(page.getByText(/Out of 50, pass 20/)).toBeVisible(); // rules come from the exam
  const marks = page.getByRole("main").getByRole("textbox");
  await expect(marks).toHaveCount(2);
  await marks.nth(0).fill("၅၁");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("The highest is 50.")).toBeVisible();
  await expect(marks.nth(0)).toBeFocused();

  await marks.nth(0).fill("၀");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/^Draft saved/)).toBeVisible();
  await expect(marks.nth(0)).toHaveValue("0");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(marks.nth(1)).toBeFocused(); // the first blank mark
  await page.getByRole("checkbox").nth(1).check();
  await expect(marks.nth(1)).toBeDisabled();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText(/The school office is reviewing these marks/)).toBeVisible();
  await expect(marks).toHaveCount(0);

  await page.getByRole("button", { name: "Request a correction" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").nth(0).fill("10");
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
  await choose(form, "Class and subject", "Grade 4 A · Myanmar");
  await form.getByLabel("Title").fill("Poem, page 25");
  await form.getByLabel("Instructions").fill("Do questions 1 to 5.");
  await form.getByLabel("Due date and time").fill(`${day(10)}T09:00`);
  await form.getByLabel("Highest possible score").fill("၂၀");
  await form.getByRole("button", { name: "Save draft" }).click();
  await row(page, "Poem, page 25").getByRole("link").click();
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("heading", { name: "Student work" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  await page.getByRole("link", { name: "← All homework" }).click();
  await expect(row(page, "Exercise 4")).toContainText("1 to check");
  await row(page, "Exercise 4").getByRole("link").click();
  await row(page, "To check").first().getByRole("button", { name: "Check work" }).click();
  const grade = page.getByRole("dialog");
  await grade.getByLabel(/^Score/).fill("9999");
  await grade.getByRole("button", { name: "Return to student" }).click();
  await expect(grade.getByText(/^The highest is 20/)).toBeVisible();
  await grade.getByLabel(/^Score/).fill("၁၈");
  await grade.getByLabel(/^Feedback/).fill("Neat work");
  await grade.getByRole("button", { name: "Return to student" }).click();
  await expect(page.getByText("Neat work")).toBeVisible();
  await page.getByRole("link", { name: "← All homework" }).click();
  await expect(row(page, "Exercise 4")).not.toContainText("to check");
});

test("leave: a wrong date is explained, and the request with its file waits for the office", async ({ page }) => {
  await open(page, "Leave");
  await page.getByRole("button", { name: "Request leave" }).click();
  const form = page.getByRole("dialog");
  await choose(form, "Type of leave", "Medical leave");
  await form.getByLabel("First day").fill(day(40));
  await form.getByLabel("Last day").fill(day(39));
  await form.getByLabel("Supporting document").setInputFiles({
    name: "ဆေးလက်မှတ်.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%fictional\n"),
  });
  await form.getByLabel("Reason").fill("Clinic appointment");
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(form.getByText("The last day is before the first day.")).toBeVisible();
  await form.getByLabel("Last day").fill(day(41));
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(row(page, "Clinic appointment")).toContainText(WAITING);

  const download = page.waitForEvent("download");
  await row(page, "Clinic appointment").getByRole("link", { name: "ဆေးလက်မှတ်.pdf" }).click();
  expect((await download).suggestedFilename()).toBe("ဆေးလက်မှတ်.pdf");
});

test("student record: a remark is kept, and support is asked for from the school office", async ({ page }) => {
  await open(page, "My classes");
  await page.getByText("Students (2)").first().click();
  await page.getByRole("link", { name: "Aung Myat" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Aung Myat/ })).toBeVisible();
  await page.getByLabel("New remark").fill("Reads aloud with confidence.");
  await page.getByRole("button", { name: "Save remark" }).click();
  await expect(row(page, "Reads aloud with confidence.")).toContainText("Daw Hnin Wai");

  await page.getByRole("button", { name: "Ask for support" }).click();
  const form = page.getByRole("dialog");
  await expect(form).toContainText("speak to the principal at once");
  await choose(form, "Kind of support", "Learning");
  await form.getByLabel("Reason").fill("Needs help with writing");
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(row(page, "Needs help with writing")).toContainText(WAITING);
});

test("search on Home finds students and tasks in both languages", async ({ page }) => {
  const main = page.getByRole("main");
  const box = page.getByRole("searchbox");
  await main.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Ask for leave" })).toBeVisible();
  await box.fill("aung myat");
  await expect(page.getByRole("dialog").getByRole("link", { name: /Aung Myat/ })).toBeVisible();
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
  await page.goto("/faculty/attendance?date=abc");
  await expect(page.getByRole("heading", { name: "Choose a class" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next day" })).toBeDisabled(); // the future is closed
});

test("settings: password and sign-ins say coming soon, and there is no pretend form", async ({ page }) => {
  await open(page, "Settings");
  await expect(page.getByRole("main").getByText(en.comingSoon.badge)).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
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
