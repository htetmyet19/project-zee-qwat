// Part 3 (academic setup) end to end: the whole setup flow (year and term,
// grade and section, subject and curriculum, teacher allocation, a student
// record with a dated enrolment, a linked login and a leaving date), school
// isolation on the students list, and both pages on a phone.
// Needs both dev servers running and the seed_demo accounts loaded (see the
// root README, "Run locally").
//
// Safe to run again and again on the same database:
// - the setup flow runs in the E2E Test School (admin@e2e.zeeqwat.test), never
//   in Demo Private School, so the people using the demo data never see it;
// - every name carries this run's RUN number, and a `test.afterEach` hook puts
//   the school back as it was: "2026–2027" current again, every record it made
//   deleted and the new login deactivated (logins can't be deleted), looking
//   records up by name, so it also cleans up after a run that failed halfway.
//   The hook still runs (with a live page) after a test timeout, and each
//   action gives up after 10 s, so a hung step can't eat the cleanup's time.
//   A failed cleanup is a soft failure: it never hides the flow's own error;
// - demo accounts always sign in with the correct password, so the login
//   lockout (5 failures per email + IP) is never tripped on them;
// - the isolation and phone tests only read.

import { type APIResponse, expect, type Page, test } from "@playwright/test";

const PASSWORD = "Demo-pass-2026";
const DEMO_ADMIN = "admin@demo.zeeqwat.test";
const NORTH_ADMIN = "admin@north.zeeqwat.test";
const E2E_ADMIN = "admin@e2e.zeeqwat.test";
const E2E_TEACHER = "E2E Teacher";
const SEEDED_YEAR = "2026–2027";

/** Passes when the page is at `pathname`, ignoring any query string. */
function atPath(pathname: string) {
  return (url: URL) => url.pathname === pathname;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(atPath("/admin"));
}

/** No horizontal page scroll: wide content scrolls inside its own box. */
function fitsWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

// A hung click or fill fails in 10 s instead of running to the test timeout.
test.use({ actionTimeout: 10_000 });

type Paged<T> = { count: number; results: T[] };
type Named = { id: number; name: string };

/**
 * The admin API as the signed-in user: same session as the page, with the
 * CSRF token from the `csrftoken` cookie on every unsafe request.
 */
function adminApi(page: Page) {
  async function headers() {
    const cookies = await page.context().cookies();
    const token = cookies.find((cookie) => cookie.name === "csrftoken")?.value ?? "";
    return { "X-CSRFToken": token };
  }
  async function send(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, data?: unknown) {
    return page.request.fetch(`/api/admin/${path}`, { method, data, headers: await headers() });
  }
  async function json<T>(response: APIResponse): Promise<T> {
    expect(response.status(), `${response.url()}: ${await response.text()}`).toBe(200);
    return (await response.json()) as T;
  }
  return {
    send,
    get: async <T>(path: string) => json<T>(await send("GET", path)),
    list: async <T>(path: string) => (await json<Paged<T>>(await send("GET", path))).results,
  };
}

type RunNames = {
  RUN: string;
  yearName: string;
  gradeName: string;
  subjectName: string;
  admissionNo: string;
  accountEmail: string;
};

/** Set by the setup flow once signed in; the afterEach hook cleans up after it. */
let toRestore: RunNames | null = null;

test.afterEach(async ({ page }) => {
  if (!toRestore) return;
  const names = toRestore;
  toRestore = null;
  try {
    await restoreE2eSchool(page, names);
    // Back as it was: "2026–2027" current, no E2E rows left.
    const years = await adminApi(page).list<Named & { is_current: boolean }>("academic-years/");
    expect.soft(years.find((item) => item.is_current)?.name).toBe(SEEDED_YEAR);
    expect.soft(years.filter((item) => item.name.startsWith("E2E"))).toEqual([]);
  } catch (error) {
    // Reported after the flow's own error, never instead of it.
    expect.soft(String(error), "cleaning up the E2E Test School failed").toBe("");
  }
});

test("admin runs the academic setup flow", async ({ page }) => {
  // Several screens and a dozen API calls: allow more than the default 30 s.
  test.setTimeout(180_000);
  const RUN = Date.now().toString().slice(-6);
  const yearName = `E2E ${RUN}`;
  const gradeName = `E2E Grade ${RUN}`;
  const sectionName = `${gradeName} A`;
  const subjectName = `E2E Subject ${RUN}`;
  const admissionNo = `E2E-${RUN}`;
  const studentName = `E2E Student ${RUN}`;
  const accountEmail = `e2e-student-${RUN}@e2e.zeeqwat.test`;
  const accountName = `E2E Account ${RUN}`;

  await signIn(page, E2E_ADMIN);
  toRestore = { RUN, yearName, gradeName, subjectName, admissionNo, accountEmail };
  const api = adminApi(page);
  const main = page.getByRole("main");

  // 1. Years: create the year and make it current.
  await page.goto("/admin/academics");
  await expect(main.getByRole("row").filter({ hasText: SEEDED_YEAR })).toBeVisible();
  await main.getByRole("button", { name: "Add year" }).click();
  const yearForm = page.getByRole("dialog", { name: "Add year" });
  await yearForm.getByRole("textbox", { name: "Name", exact: true }).fill(yearName);
  await yearForm.getByLabel("Start date").fill("2090-06-01");
  await yearForm.getByLabel("End date").fill("2091-03-31");
  await yearForm.getByRole("button", { name: "Save" }).click();
  await expect(yearForm).toBeHidden();

  const yearRow = main.getByRole("row").filter({ hasText: yearName });
  const seededRow = main.getByRole("row").filter({ hasText: SEEDED_YEAR });
  await expect(yearRow).toBeVisible();
  await expect(seededRow.getByText("Current", { exact: true })).toBeVisible();
  await yearRow.getByRole("button", { name: `Set as current ${yearName}` }).click();
  const confirm = page.getByRole("dialog", { name: `Set ${yearName} as the current year?` });
  await confirm.getByRole("button", { name: "Set as current" }).click();
  await expect(confirm).toBeHidden();
  // The "Current" badge moves to the new year.
  await expect(yearRow.getByText("Current", { exact: true })).toBeVisible();
  await expect(seededRow.getByText("Current", { exact: true })).toHaveCount(0);

  // 2. Terms: add Term 1 to the new year.
  await yearRow.getByRole("button", { name: `Terms ${yearName}` }).click();
  const terms = page.getByRole("dialog", { name: `Terms of ${yearName}` });
  await expect(terms.getByText("No terms yet. A year can run without terms.")).toBeVisible();
  await terms.getByRole("button", { name: "Add term" }).click();
  const termForm = page.getByRole("dialog", { name: "Add term" });
  await termForm.getByLabel("Term name").fill("Term 1");
  await termForm.getByLabel("Start date").fill("2090-06-01");
  await termForm.getByLabel("End date").fill("2090-10-31");
  await termForm.getByRole("button", { name: "Save" }).click();
  await expect(terms.getByRole("row").filter({ hasText: "Term 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(terms).toBeHidden();

  // 3. Grades & sections: the grade, then section A with its class teacher and room.
  await main.getByRole("tab", { name: "Grades & sections" }).click();
  await main.getByRole("button", { name: "Add grade" }).click();
  const gradeForm = page.getByRole("dialog", { name: "Add grade" });
  await gradeForm.getByRole("textbox", { name: "Name", exact: true }).fill(gradeName);
  await gradeForm.getByLabel("Order").fill("99");
  await gradeForm.getByRole("button", { name: "Save" }).click();
  await expect(gradeForm).toBeHidden();

  const gradeCard = main.getByRole("region", { name: gradeName });
  await expect(gradeCard.getByText(`No sections in ${yearName} yet.`)).toBeVisible();
  await gradeCard.getByRole("button", { name: `Add section ${gradeName}` }).click();
  const sectionForm = page.getByRole("dialog", { name: "Add section" });
  await sectionForm.getByLabel("Section name").fill("A");
  await sectionForm.getByLabel("Room").fill(`R-${RUN}`);
  await sectionForm.getByLabel("Class teacher").selectOption({ label: E2E_TEACHER });
  await sectionForm.getByRole("button", { name: "Save" }).click();
  await expect(sectionForm).toBeHidden();
  const sectionItem = gradeCard.getByRole("listitem").filter({ hasText: sectionName });
  await expect(sectionItem).toContainText(`Class teacher: ${E2E_TEACHER}`);
  await expect(sectionItem).toContainText(`Room R-${RUN}`);

  // 4. Subjects & curriculum: the subject, ticked for the new grade.
  await main.getByRole("tab", { name: "Subjects & curriculum" }).click();
  await main.getByRole("button", { name: "Add subject" }).first().click();
  const subjectForm = page.getByRole("dialog", { name: "Add subject" });
  await subjectForm.getByLabel("Subject name").fill(subjectName);
  await subjectForm.getByLabel("Code").fill(`E${RUN}`);
  await subjectForm.getByRole("button", { name: "Save" }).click();
  await expect(subjectForm).toBeHidden();
  const cell = main.getByRole("checkbox", { name: `${subjectName} for ${gradeName}` });
  await cell.check();
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByRole("status").filter({ hasText: "Changes saved." })).toBeVisible();
  await expect(cell).toBeChecked();

  // 5. Teacher allocation: stage E2E Teacher for the subject, then save the section.
  await main.getByRole("tab", { name: "Teacher allocation" }).click();
  await main.getByLabel("Section", { exact: true }).selectOption({ label: sectionName });
  const teacherSelect = main.getByRole("combobox", { name: `Teacher for ${subjectName}` });
  await teacherSelect.selectOption({ label: E2E_TEACHER });
  await expect(main.getByRole("status")).toHaveText(`Unsaved changes: ${subjectName}`);
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByRole("status")).toHaveText("Changes saved.");
  await expect(teacherSelect.locator("option:checked")).toHaveText(E2E_TEACHER);

  const year = (await api.list<Named>("academic-years/")).find((item) => item.name === yearName)!;
  const section = (await api.list<Named & { display_name: string }>(`sections/?academic_year=${year.id}`)).find(
    (item) => item.display_name === sectionName,
  )!;
  const assignments = await api.list<{ teacher_name: string; subject_name: string }>(
    `teaching-assignments/?section=${section.id}`,
  );
  expect(assignments).toEqual([expect.objectContaining({ teacher_name: E2E_TEACHER, subject_name: subjectName })]);

  // 6. Through the API: a student-role login to link.
  const created = await api.send("POST", "users/", { email: accountEmail, full_name: accountName, role: "student" });
  expect(created.status(), await created.text()).toBe(201);

  // 7. Students: the record, its enrolment with a start date, and the linked login.
  await page.goto("/admin/students");
  await main.getByRole("button", { name: "Create student" }).first().click();
  const studentForm = page.getByRole("dialog", { name: "Create student" });
  await studentForm.getByLabel("Admission number").fill(admissionNo);
  await studentForm.getByLabel("Full name").fill(studentName);
  await studentForm.getByLabel("Date of birth").fill("2015-05-01");
  await studentForm.getByLabel("Gender").selectOption({ label: "Female" });
  await studentForm.getByRole("button", { name: "Create student" }).click();
  await expect(studentForm).toBeHidden();

  await main.getByRole("searchbox", { name: "Search students" }).fill(admissionNo);
  await expect(page).toHaveURL((url) => url.searchParams.get("search") === admissionNo);
  const studentRow = main.getByRole("row").filter({ hasText: admissionNo });
  await expect(studentRow).toContainText("Not enrolled");
  await studentRow.click();

  const detail = page.getByRole("dialog", { name: studentName });
  await detail.getByRole("button", { name: "Enrol" }).click();
  const enrol = page.getByRole("dialog", { name: `Enrol in ${yearName}` });
  await enrol.getByLabel("Section").selectOption({ label: sectionName });
  await enrol.getByLabel("Roll number").fill("1");
  await enrol.getByLabel("Start date").fill("2090-07-01");
  await enrol.getByRole("button", { name: "Enrol" }).click();
  await expect(enrol).toBeHidden();
  await expect(detail).toContainText(sectionName);
  await expect(detail.getByText("In this class from Jul 1, 2090")).toBeVisible();

  await detail.getByRole("button", { name: "Link account" }).click();
  const link = page.getByRole("dialog", { name: "Link account" });
  await link.getByLabel("Student account").selectOption({ label: `${accountName} (${accountEmail})` });
  await link.getByRole("button", { name: "Link account" }).click();
  await expect(link).toBeHidden();
  await expect(detail.getByText(accountEmail)).toBeVisible();
  await expect(detail.getByRole("button", { name: "Unlink account" })).toBeVisible();

  // 8. Mark as left on 2091-01-15.
  await detail.getByRole("button", { name: "Mark as left" }).click();
  const leave = page.getByRole("dialog", { name: "Left school" });
  await leave.getByLabel("Left school on").fill("2091-01-15");
  await leave.getByRole("button", { name: "Save leaving date" }).click();
  await expect(leave).toBeHidden();
  await expect(detail.getByRole("button", { name: "Change leaving date" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();

  // The row shows the class, the login and the leaving badge. The date is
  // still ahead of today, so the badge reads "Leaves …" (it turns into
  // "Left …" once the day has passed).
  await expect(studentRow).toContainText(sectionName);
  await expect(studentRow).toContainText(accountEmail);
  await expect(studentRow).toContainText("Leaves Jan 15, 2091");

  const enrolments = await api.list<{ student_name: string; start_date: string; end_date: string | null }>(
    `enrollments/?section=${section.id}`,
  );
  expect(enrolments).toEqual([
    expect.objectContaining({ student_name: studentName, start_date: "2090-07-01", end_date: "2091-01-15" }),
  ]);
});

/**
 * Puts the E2E Test School back: the seeded year current again, then deletes
 * what the flow made (children first), and deactivates the new login. Every
 * record is found by its RUN name, so whatever the flow didn't get to is
 * skipped. A failure here fails the test (soft), without hiding the flow's error.
 */
async function restoreE2eSchool(page: Page, names: RunNames) {
  const api = adminApi(page);
  const checkDeleted = async (path: string) => {
    const response = await api.send("DELETE", path);
    expect.soft(response.status(), `DELETE ${path}: ${await response.text()}`).toBe(204);
  };

  const years = await api.list<Named & { is_current: boolean }>("academic-years/");
  const seeded = years.find((item) => item.name === SEEDED_YEAR)!;
  if (!seeded.is_current) {
    const response = await api.send("POST", `academic-years/${seeded.id}/set-current/`);
    expect.soft(response.status(), await response.text()).toBe(200);
  }
  const year = years.find((item) => item.name === names.yearName);
  const grade = (await api.list<Named>("grades/")).find((item) => item.name === names.gradeName);
  const subject = (await api.list<Named>("subjects/")).find((item) => item.name === names.subjectName);
  const sections =
    year && grade ? await api.list<Named>(`sections/?academic_year=${year.id}&grade=${grade.id}`) : [];

  for (const section of sections) {
    for (const enrolment of await api.list<Named>(`enrollments/?section=${section.id}`)) {
      await checkDeleted(`enrollments/${enrolment.id}/`);
    }
    for (const assignment of await api.list<Named>(`teaching-assignments/?section=${section.id}`)) {
      await checkDeleted(`teaching-assignments/${assignment.id}/`);
    }
  }
  if (year && grade) {
    const response = await api.send("PUT", "curriculum/", { academic_year: year.id, grade: grade.id, subjects: [] });
    expect.soft(response.status(), await response.text()).toBe(200);
  }
  for (const section of sections) {
    await checkDeleted(`sections/${section.id}/`);
  }
  if (grade) await checkDeleted(`grades/${grade.id}/`);
  if (subject) await checkDeleted(`subjects/${subject.id}/`);
  const students = await api.list<Named & { admission_no: string }>(
    `students/?search=${encodeURIComponent(names.admissionNo)}`,
  );
  for (const student of students.filter((item) => item.admission_no === names.admissionNo)) {
    await checkDeleted(`students/${student.id}/`);
  }
  if (year) {
    for (const term of await api.list<Named>(`terms/?academic_year=${year.id}`)) {
      await checkDeleted(`terms/${term.id}/`);
    }
    await checkDeleted(`academic-years/${year.id}/`);
  }
  const users = await api.list<{ id: number; email: string; status: string }>(
    `users/?search=${encodeURIComponent(names.accountEmail)}`,
  );
  for (const user of users.filter((item) => item.email === names.accountEmail && item.status !== "inactive")) {
    const response = await api.send("POST", `users/${user.id}/deactivate/`);
    expect.soft(response.status(), await response.text()).toBe(200);
  }
}

test("north admin sees none of the demo school's students", async ({ page }) => {
  await signIn(page, NORTH_ADMIN);
  await page.goto("/admin/students");
  const main = page.getByRole("main");

  // Exactly the 2 north students: the header row plus two.
  await expect(main.getByRole("row")).toHaveCount(3);
  await expect(main.getByText(/^DPS-/)).toHaveCount(0);

  await main.getByRole("searchbox", { name: "Search students" }).fill("Aung Myat");
  await expect(page).toHaveURL((url) => url.searchParams.get("search") === "Aung Myat");
  await expect(main.getByText("No students match these filters")).toBeVisible();
  await expect(main.getByRole("row").filter({ hasText: "Aung Myat" })).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("academic pages work on a phone", async ({ page }) => {
    await signIn(page, DEMO_ADMIN);
    const main = page.getByRole("main");

    await page.goto("/admin/academics");
    await expect(main.getByRole("row").filter({ hasText: SEEDED_YEAR })).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
    // Every tab is reachable (the tab list scrolls in its own box) and the page still fits.
    for (const [name, heading] of [
      ["Grades & sections", "Grades and their sections"],
      ["Subjects & curriculum", "Subjects"],
      ["Teacher allocation", "Teacher allocation"],
      ["Academic years", "Academic years"],
    ] as const) {
      await main.getByRole("tab", { name }).click();
      await expect(main.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
      await expect(main.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      expect(await fitsWidth(page), `${name} fits the screen`).toBe(true);
    }

    await page.goto("/admin/students");
    await expect(main.getByRole("row").nth(1)).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
    const create = main.getByRole("button", { name: "Create student" });
    await expect(create).toBeVisible();
    await expect(create).toHaveCSS("height", "40px");
  });
});
