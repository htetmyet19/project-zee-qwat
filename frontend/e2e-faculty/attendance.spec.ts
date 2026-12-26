import { expect, type Page, test } from "@playwright/test";

import my from "../messages/my.json";
import { admin, signIn, switchToBurmese } from "./helpers";

/** Opens a class from today's list, whatever time it is now. */
async function takeAttendance(page: Page, className: string) {
  const row = page.getByRole("listitem").filter({ hasText: className }).filter({ hasText: "Period" }).first();
  await row.getByRole("link", { name: "Take attendance" }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: new RegExp(`^${className.replace(/[()]/g, "\\$&")}`) }),
  ).toBeVisible();
}

test("smoke path: dashboard, attendance, reload, correction, approval", async ({ page }) => {
  await signIn(page);
  await takeAttendance(page, "Grade 5 (A)");

  const students = page
    .getByRole("main")
    .getByRole("group")
    .filter({ has: page.getByRole("radio") });
  await expect(students).toHaveCount(7);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByText("7 still to mark")).toBeVisible();
  const submit = page.getByRole("button", { name: "Submit attendance" });
  await expect(submit).toBeDisabled();

  await students.first().getByText("Late", { exact: true }).click();
  await expect(page.getByText("6 still to mark")).toBeVisible();
  await page.getByRole("button", { name: "Mark the rest present" }).click();
  await expect(students.first().getByRole("radio", { name: "Late" })).toBeChecked();
  await expect(page.getByText("Everyone is marked")).toBeVisible();

  await submit.click();
  const confirm = page.getByRole("dialog", { name: "Submit this attendance?" });
  await confirm.getByRole("button", { name: "Submit attendance" }).click();
  await expect(page.getByText(/^Submitted by Daw Hnin Wai/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/It is locked/)).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  const rows = page.getByRole("main").getByRole("listitem").filter({ hasText: "Aye Chan" });
  await expect(rows.first()).toContainText("Late");

  await page.getByRole("button", { name: "Request a correction" }).click();
  const dialog = page.getByRole("dialog", { name: "Request a correction" });
  await dialog.getByRole("group").first().getByText("Excused", { exact: true }).click();
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog.getByText("Fill this in.")).toBeVisible();
  await dialog.getByLabel("Reason").fill("Parent phoned the office");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText(/Your correction is waiting for the school office/)).toBeVisible();
  await expect(rows.first()).toContainText("Late"); // the original stays

  const id = admin("list").match(
    /([0-9a-f-]{36})[^\n]*attendance_correction|attendance_correction[^\n]*?([0-9a-f-]{36})/,
  );
  admin("approve", (id?.[1] ?? id?.[2])!);
  await page.reload();
  await expect(rows.first()).toContainText("Excused");

  await page.goto("/faculty");
  await expect(page.getByRole("link", { name: /Attendance.*1 of 3 classes submitted/ })).toBeVisible();
  const lesson = page.getByRole("listitem").filter({ hasText: "Grade 5 (A)" }).filter({ hasText: "Period" }).first();
  await expect(lesson.getByRole("link", { name: "View attendance" })).toBeVisible();
});

test("marks survive a language switch and a failed save, and nothing is reported as saved", async ({ page }) => {
  await signIn(page);
  await takeAttendance(page, "Grade 5 (B)");
  const students = page
    .getByRole("main")
    .getByRole("group")
    .filter({ has: page.getByRole("radio") });
  await students.first().getByText("Absent", { exact: true }).click();

  await switchToBurmese(page);
  await expect(students.first().getByRole("radio", { name: my.faculty.status.absent, exact: true })).toBeChecked();
  await expect(page.getByText("၇ ဦး မှတ်ရန် ကျန်")).toBeVisible();

  await page.getByRole("button", { name: my.faculty.attendance.markRest }).click();
  await page.route("**/api/teacher/attendance/register/", (route) => route.abort());
  await page.getByRole("button", { name: my.faculty.attendance.submit }).click();
  await page.getByRole("dialog").getByRole("button", { name: my.faculty.attendance.submit }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(my.faculty.errors.network);
  await expect(students.first().getByRole("radio", { name: my.faculty.status.absent, exact: true })).toBeChecked();
});

test("a register can be marked with the keyboard", async ({ page }) => {
  await signIn(page);
  await takeAttendance(page, "Grade 6 (A)");
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("radio").first()).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(page.getByText("8 still to mark")).toBeVisible();
});
