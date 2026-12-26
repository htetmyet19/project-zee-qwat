import { expect, test } from "@playwright/test";

import { choose, open, signIn } from "./helpers";

function localInput(daysAhead: number): string {
  return `${new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10)}T09:00`;
}

test("assignment: draft, publish, then check and return a student's work", async ({ page }) => {
  await signIn(page);
  await open(page, "Homework");

  await page.getByRole("button", { name: "Give homework" }).click();
  const form = page.getByRole("dialog", { name: "Give homework" });
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByText("Fill this in.")).toHaveCount(5);
  await choose(form, "Class and subject", "Grade 5 (A) · English");
  await form.getByLabel("Title").fill("Read chapter 4");
  await form.getByLabel("Instructions").fill("Write five sentences.");
  await form.getByLabel("Due date and time").fill(localInput(3));
  await form.getByLabel("Highest possible score").fill("၂၀");
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form).toBeHidden();

  const row = page.getByRole("listitem").filter({ hasText: "Read chapter 4" });
  await expect(row).toContainText("Draft");
  await row.getByRole("link", { name: "Read chapter 4" }).click();
  await expect(page.getByText("Marked out of 20")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("heading", { name: "Student work" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  // Work that a student already handed in (demo data).
  await page.getByRole("link", { name: "← All homework" }).click();
  const waiting = page
    .getByRole("listitem")
    .filter({ hasText: /\d+ to check/ })
    .first();
  const before = Number((await waiting.innerText()).match(/(\d+) to check/)![1]);
  const link = waiting.getByRole("link");
  const title = await link.innerText();
  await link.click();
  const work = page.getByRole("listitem").filter({ hasText: "To check" }).first();
  await work.getByRole("button", { name: "Check work" }).click();
  const grade = page.getByRole("dialog");
  await grade.getByLabel(/^Score/).fill("9999");
  await grade.getByRole("button", { name: "Return to student" }).click();
  await expect(grade.getByText(/^The highest is \d+/)).toBeVisible();
  await grade.getByLabel(/^Score/).fill("၅");
  await grade.getByLabel(/^Feedback/).fill("Clear answers");
  await grade.getByRole("button", { name: "Return to student" }).click();
  await expect(grade).toBeHidden();
  await expect(page.getByText("Clear answers")).toBeVisible();
  await page.getByRole("link", { name: "← All homework" }).click();
  const after = page.getByRole("listitem").filter({ hasText: title });
  if (before > 1) {
    await expect(after).toContainText(`${before - 1} to check`);
  } else {
    await expect(after).not.toContainText("to check");
  }
});

test("marks: validation, Burmese digits, zero, absence, draft, submit, lock, correction", async ({ page }) => {
  await signIn(page);
  await open(page, "Exam marks");
  await page.getByRole("link", { name: "Grade 5 (B) · English" }).first().click();
  await expect(page.getByText(/Out of 40, pass 16/)).toBeVisible(); // rules come from the exam

  const marks = page.getByRole("main").getByRole("textbox");
  await expect(marks).toHaveCount(8);
  await marks.nth(0).fill("၃၅.၅");
  await marks.nth(1).fill("0");
  await marks.nth(2).fill("41");
  await page.getByRole("checkbox").nth(3).check();
  await expect(marks.nth(3)).toBeDisabled();
  await expect(page.getByText("4 still to enter")).toBeVisible();

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("The highest is 40.")).toBeVisible();
  await expect(marks.nth(2)).toBeFocused();
  await expect(marks.nth(0)).toHaveValue("၃၅.၅");

  await marks.nth(2).fill("28");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/^Draft saved/)).toBeVisible();
  await page.reload();
  await expect(marks.nth(0)).toHaveValue("35.5");
  await expect(marks.nth(1)).toHaveValue("0");
  await expect(page.getByRole("checkbox").nth(3)).toBeChecked();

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
  await expect(page.getByText(/Your correction is waiting for the school office/)).toBeVisible();
  await expect(page.getByText(/: 0 → 10$/)).toBeVisible();
});

test("phone: the first invalid mark is visible, not behind the buttons", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page);
  await page.goto("/faculty/marks");
  await page.getByRole("link", { name: "Grade 5 (A) · English" }).first().click();
  const mark = page.getByRole("main").getByRole("textbox").nth(2);
  await mark.fill("99");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(mark).toBeFocused();
  const onTop = await mark.evaluate((input) => {
    const box = input.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === input;
  });
  expect(onTop).toBe(true);
});
