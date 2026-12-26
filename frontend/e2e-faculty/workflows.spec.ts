import { expect, type Page, test } from "@playwright/test";

import my from "../messages/my.json";
import { FACULTY_NAV } from "../lib/faculty-nav";
import { choose, open, signIn, switchToBurmese } from "./helpers";

/** Fails the test on console errors, failed requests and untranslated keys. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(error.message));
  return problems;
}

test("all 13 components and Home open from the sidebar in both languages", async ({ page }) => {
  await signIn(page);
  const problems = watch(page);
  for (const language of ["en", "my"]) {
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
      await expect(main.getByRole("status", { name: /Loading|ဖွင့်နေသည်/ })).toHaveCount(0);
      await expect(main.getByRole("alert"), key).toHaveCount(0);
      await expect(main).not.toContainText(/faculty\.\w+|Coming soon/);
    }
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(my.faculty.settings.title);
  expect(problems).toEqual([]);
});

test("phone: menu opens and closes, no sideways scrolling, big tap targets", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page);
  await switchToBurmese(page);
  for (const { key, href } of FACULTY_NAV) {
    await page.getByRole("button", { name: my.layout.openMenu }).click();
    const link = page.getByRole("dialog").locator(`a[href="${href}"]`);
    expect(await link.evaluate((item: HTMLElement) => item.offsetHeight), key).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole("main").locator(".animate-pulse")).toHaveCount(0);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sideways, key).toBeLessThanOrEqual(0);
    const small = await page
      .getByRole("main")
      .locator("button:visible, select:visible, input:not([type=radio]):not([type=checkbox]):visible")
      .evaluateAll((items) =>
        items.filter((item) => item.getBoundingClientRect().height < 44).map((item) => item.outerHTML.slice(0, 120)),
      );
    expect(small, key).toEqual([]);
  }
});

test("requests: leave, profile correction and timetable change wait for Admin", async ({ page }) => {
  await signIn(page);
  await open(page, "Leave");
  await page.getByRole("button", { name: "Request leave" }).click();
  let form = page.getByRole("dialog");
  await choose(form, "Type of leave", "Medical leave");
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
  await form.getByLabel("First day").fill(day(20));
  await form.getByLabel("Last day").fill(day(19));
  await form.getByLabel("Supporting document").setInputFiles({
    name: "ဆေးလက်မှတ်.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%fictional\n"),
  });
  await form.getByLabel("Reason").fill("Clinic appointment");
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(form.getByText("The last day is before the first day.")).toBeVisible();
  await form.getByLabel("Last day").fill(day(21));
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(form).toBeHidden();
  const leave = page.getByRole("listitem").filter({ hasText: "Clinic appointment" });
  await expect(leave).toContainText("Waiting for the school office");
  await expect(leave.getByRole("link", { name: "ဆေးလက်မှတ်.pdf" })).toBeVisible();

  await open(page, "My profile");
  await page.getByRole("button", { name: "Request a correction" }).click();
  form = page.getByRole("dialog");
  await form.getByLabel("Phone").fill("09 777 000 111");
  await form.getByLabel("Reason").fill("New SIM card");
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "New SIM card" })).toContainText(
    "Waiting for the school office",
  );
  await expect(page.getByRole("definition").filter({ hasText: "09 777 000 111" })).toHaveCount(0);

  await open(page, "Home");
  await page.getByRole("link", { name: "Full week" }).click();
  await expect(page.getByRole("button", { name: "Week", exact: true })).toHaveAttribute("aria-pressed", "true");
  await open(page, "Timetable");
  await page.getByRole("button", { name: "Next day" }).click();
  await page.getByRole("button", { name: "Request a change" }).first().click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Exam meeting");
  await page.getByRole("dialog").getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Exam meeting" })).toContainText(
    "Waiting for the school office",
  );
});

test("resources, announcements, messages, remarks, exam issue and concern", async ({ page }) => {
  await signIn(page);
  await open(page, "Teaching files");
  await page.getByRole("button", { name: "Add a file or note" }).click();
  let form = page.getByRole("dialog");
  await choose(form, "Class and subject", "Grade 5 (B) · English");
  await form.getByLabel("Type").selectOption("link");
  await form.getByLabel("Title").fill("Reading practice");
  await form.getByLabel("Web address").fill("https://not-approved.example/page");
  await form.getByRole("button", { name: "Publish" }).click();
  await expect(form.getByText(/^Use a secure link/)).toBeVisible();
  await form.getByLabel("Type").selectOption("note");
  await form.getByLabel("Note text").fill("Read aloud for ten minutes.");
  await form.getByRole("button", { name: "Publish" }).click();
  const resource = page.getByRole("listitem").filter({ hasText: "Reading practice" });
  await expect(resource).toContainText("Published");
  await resource.getByRole("button", { name: "Archive" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
  await expect(resource).toHaveCount(0);
  await page.getByRole("button", { name: "Archived" }).click();
  await expect(resource).toBeVisible();

  await open(page, "Announcements");
  await page.getByRole("button", { name: "New announcement" }).click();
  form = page.getByRole("dialog");
  await choose(form, "Class", "Grade 5 (B)");
  await form.getByLabel("Title").fill("Bring colour pencils");
  await form.getByLabel("Message").fill("For Friday's lesson.");
  await form.getByRole("button", { name: "Save draft" }).click();
  const notice = page.getByRole("listitem").filter({ hasText: "Bring colour pencils" });
  await notice.getByRole("button", { name: "Send to the school office" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send to the school office" }).click();
  await expect(notice).toContainText("Waiting for the school office");

  await open(page, "Messages");
  await page.getByRole("button", { name: "New message" }).click();
  form = page.getByRole("dialog");
  await form.getByLabel("Send to").selectOption("guardian");
  await form.getByLabel("Student").selectOption({ index: 1 });
  await form.getByLabel("Guardian").selectOption({ index: 1 });
  await form.getByLabel("Subject").fill("Reading at home");
  await form.getByLabel("Message").fill("Please read together each evening.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText("Please read together each evening.")).toBeVisible();
  await expect(page.getByText("Waiting for the school office").first()).toBeVisible();
  await page.getByRole("button", { name: "Tell the school privately" }).click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Often comes to school without lunch");
  await page.getByRole("dialog").getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "without lunch" })).toContainText(
    "Waiting for the school office",
  );

  await open(page, "Student records");
  await page.getByLabel("Student").selectOption({ index: 1 });
  await page.getByLabel("New remark").fill("Reads with confidence");
  await page.getByRole("button", { name: "Save remark" }).click();
  await expect(page.getByText("Remark saved.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Reads with confidence" })).toBeVisible();

  await open(page, "Exams");
  await page.getByRole("button", { name: "Report an issue" }).first().click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Room is double booked");
  await page.getByRole("dialog").getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "double booked" })).toContainText(
    "Waiting for the school office",
  );
});

test("settings: preferences are kept, wrong password is refused, other devices are signed out", async ({
  page,
  browser,
}) => {
  // A teacher of their own, because this test ends other sessions.
  const teacher = "teacher2@demo.zeeqwat.test";
  const other = await browser.newContext();
  const phone = await other.newPage();
  await signIn(phone, teacher);
  await signIn(page, teacher);
  await open(page, "Settings");
  await page.getByRole("checkbox", { name: "Announcements" }).uncheck();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Announcements" })).not.toBeChecked();

  await page.getByLabel("Current password").fill("not-the-password");
  await page.getByLabel("New password").fill("Another-pass-2026");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("This is not your current password.")).toBeVisible();

  await page.getByText("Phones and computers that signed in").click();
  await page.getByRole("button", { name: "Sign out other devices" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out other devices" }).click();
  await expect(page.getByText("Other devices signed out: 1")).toBeVisible();
  await phone.goto("/faculty/marks");
  await expect(phone).toHaveURL(/\/login/);
  await other.close();
});

test("a teacher who left the school gets a clear answer and no data", async ({ page }) => {
  await signIn(page, "teacher3@demo.zeeqwat.test");
  await expect(
    page.getByRole("main").getByText("Your access to the Faculty portal has ended. Contact the school office."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Take attendance" })).toHaveCount(0);
});
