// Admin slice 5 (guardians & parent links) end to end: an admin adds two
// guardians to a student from the student dialog, moves the fee payer between
// them, reuses one for a brother or sister, links a parent login, then unlinks
// and deletes the other from the guardian list. Then the guardian screens on a
// phone.
// Needs both dev servers running and the seed_demo accounts loaded (see the
// root README, "Run locally").
//
// Safe to run again and again on the same database:
// - everything runs in the E2E Test School (admin@e2e.zeeqwat.test), never in
//   Demo Private School;
// - every record carries this run's RUN number, and a `test.afterEach` hook
//   deletes what the run made (links, then guardians, then students), looking
//   records up by name, so it also cleans up after a run that failed halfway.
//   A failed cleanup is a soft failure: it never hides the test's own error;
// - before the flow, parent@e2e.zeeqwat.test is released from any guardian an
//   earlier failed run left it on, so "Link login" always finds it;
// - demo accounts always sign in with the correct password, so the login
//   lockout (5 failures per email + IP) is never tripped on them.

import { type APIResponse, expect, type Locator, type Page, test } from "@playwright/test";

const PASSWORD = "Demo-pass-2026";
const E2E_ADMIN = "admin@e2e.zeeqwat.test";
const E2E_PARENT = "parent@e2e.zeeqwat.test";
const E2E_PARENT_NAME = "E2E Parent";

const RUN = Date.now().toString().slice(-6);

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
type GuardianRow = {
  id: number;
  full_name: string;
  user: { id: number; full_name: string; email: string } | null;
};
type StudentRow = { id: number; full_name: string };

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
  async function send(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, data?: unknown) {
    return page.request.fetch(`/api/admin/${path}`, { method, data, headers: await headers() });
  }
  async function json<T>(response: APIResponse, status = 200): Promise<T> {
    expect(response.status(), `${response.url()}: ${await response.text()}`).toBe(status);
    return (await response.json()) as T;
  }
  /** Every page of a paged list. */
  async function listAll<T>(path: string): Promise<T[]> {
    const rows: T[] = [];
    const joiner = path.includes("?") ? "&" : "?";
    for (let pageNo = 1; ; pageNo += 1) {
      const data = await json<Paged<T>>(await send("GET", `${path}${joiner}page=${pageNo}`));
      rows.push(...data.results);
      if (rows.length >= data.count || data.results.length === 0) return rows;
    }
  }
  return {
    send,
    get: async <T>(path: string) => json<T>(await send("GET", path)),
    create: async <T>(path: string, data: unknown) => json<T>(await send("POST", path, data), 201),
    list: async <T>(path: string) => (await json<Paged<T>>(await send("GET", path))).results,
    listAll,
  };
}

/** Whether this run's cleanup should look for records. */
let cleanUp = false;

test.afterEach(async ({ page }) => {
  if (!cleanUp) return;
  cleanUp = false;
  try {
    await removeRunRecords(page);
  } catch (error) {
    // Reported after the test's own error, never instead of it.
    expect.soft(String(error), "cleaning up the E2E Test School failed").toBe("");
  }
});

/**
 * Deletes this run's guardians (their links first, then their logins
 * unlinked), then this run's students. Records are found by name, so whatever
 * the test didn't get to make is skipped.
 */
async function removeRunRecords(page: Page) {
  const api = adminApi(page);
  const check = async (response: APIResponse, status: number, what: string) => {
    expect.soft(response.status(), `${what}: ${await response.text()}`).toBe(status);
  };

  const guardians = (await api.listAll<GuardianRow>(`guardians/?search=${encodeURIComponent("E2E Guardian")}`)).filter(
    (guardian) => guardian.full_name.endsWith(RUN),
  );
  for (const guardian of guardians) {
    for (const link of await api.list<{ id: number }>(`guardian-links/?guardian=${guardian.id}`)) {
      await check(await api.send("DELETE", `guardian-links/${link.id}/`), 204, `DELETE link ${link.id}`);
    }
    if (guardian.user) {
      await check(await api.send("POST", `guardians/${guardian.id}/unlink-account/`), 200, `unlink ${guardian.full_name}`);
    }
    await check(await api.send("DELETE", `guardians/${guardian.id}/`), 204, `DELETE ${guardian.full_name}`);
  }

  const students = (await api.listAll<StudentRow>(`students/?search=${encodeURIComponent("E2E Kid")}`)).filter(
    (student) => student.full_name.endsWith(RUN),
  );
  for (const student of students) {
    await check(await api.send("DELETE", `students/${student.id}/`), 204, `DELETE ${student.full_name}`);
  }
}

async function createStudent(page: Page, fullName: string, admissionNo: string) {
  return adminApi(page).create<StudentRow>("students/", {
    admission_no: admissionNo,
    full_name: fullName,
    date_of_birth: "2015-05-01",
    gender: "female",
  });
}

/** Opens a student's detail dialog from the Students page. */
async function openStudent(page: Page, studentName: string) {
  const main = page.getByRole("main");
  await page.goto("/admin/students");
  await main.getByRole("searchbox", { name: "Search students" }).fill(studentName);
  await expect(page).toHaveURL((url) => url.searchParams.get("search") === studentName);
  await main.getByRole("row").filter({ hasText: studentName }).click();
  const detail = page.getByRole("dialog", { name: studentName });
  await expect(detail.getByRole("heading", { name: "Guardians", exact: true })).toBeVisible();
  // The links have loaded once "Add guardian" is enabled.
  await expect(detail.getByRole("button", { name: "Add guardian", exact: true })).toBeEnabled();
  return detail;
}

test("admin adds guardians, moves the payer, links siblings and a parent login", async ({ page }) => {
  // Five screens and a dozen API calls: allow more than the default 30 s.
  test.setTimeout(180_000);
  const kidA = `E2E Kid A ${RUN}`;
  const kidB = `E2E Kid B ${RUN}`;
  const one = `E2E Guardian One ${RUN}`;
  const two = `E2E Guardian Two ${RUN}`;

  await signIn(page, E2E_ADMIN);
  cleanUp = true;
  const api = adminApi(page);
  const main = page.getByRole("main");

  // Setup: the two students, and parent@e2e free to link. Search can't find
  // its guardian (it matches the guardian's own email, not the login's), so
  // every page is read; the E2E school has only e2e guardians.
  await createStudent(page, kidA, `E2E-G-${RUN}-1`);
  await createStudent(page, kidB, `E2E-G-${RUN}-2`);
  for (const guardian of await api.listAll<GuardianRow>("guardians/")) {
    if (guardian.user?.email === E2E_PARENT) {
      const response = await api.send("POST", `guardians/${guardian.id}/unlink-account/`);
      expect(response.status(), await response.text()).toBe(200);
    }
  }

  // 1. Kid A: a new guardian, the first, so "Pays the fees" is pre-ticked.
  let detail = await openStudent(page, kidA);
  await detail.getByRole("button", { name: "Add guardian", exact: true }).click();
  let add = page.getByRole("dialog", { name: `Add a guardian for ${kidA}` });
  await add.getByRole("button", { name: "Add a new guardian" }).click();
  await add.getByRole("textbox", { name: "Name", exact: true }).fill(one);
  await add.getByRole("textbox", { name: "Phone" }).fill(`09 ${RUN} 11`);
  await add.getByLabel("Relation").selectOption({ label: "Father" });
  await expect(add.getByRole("checkbox", { name: "Pays the fees" })).toBeChecked();
  await add.getByRole("checkbox", { name: "Teachers may contact" }).check();
  await add.getByRole("button", { name: "Add guardian", exact: true }).click();
  await expect(add).toBeHidden();

  const cardOne = detail.getByRole("listitem").filter({ hasText: one });
  await expect(cardOne.getByText("Pays the fees", { exact: true })).toBeVisible();
  await expect(cardOne.getByText("Teachers may contact", { exact: true })).toBeVisible();
  await expect(cardOne.getByRole("link", { name: `09${RUN}11` })).toHaveAttribute("href", `tel:09${RUN}11`);

  // 2. A second guardian who takes over the fees.
  await detail.getByRole("button", { name: "Add guardian", exact: true }).click();
  add = page.getByRole("dialog", { name: `Add a guardian for ${kidA}` });
  await add.getByRole("button", { name: "Add a new guardian" }).click();
  await add.getByRole("textbox", { name: "Name", exact: true }).fill(two);
  await add.getByRole("textbox", { name: "Phone" }).fill(`09${RUN}22`);
  await add.getByLabel("Relation").selectOption({ label: "Mother" });
  const payer = add.getByRole("checkbox", { name: "Pays the fees" });
  await expect(payer).not.toBeChecked();
  await payer.check();
  await expect(add.getByText(`Replaces ${one} as the fee payer.`)).toBeVisible();
  await add.getByRole("button", { name: "Add guardian", exact: true }).click();
  await expect(add).toBeHidden();

  const cardTwo = detail.getByRole("listitem").filter({ hasText: two });
  await expect(cardTwo.getByText("Pays the fees", { exact: true })).toBeVisible();
  await expect(cardOne.getByText("Pays the fees", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();

  // 3. Kid B: the same father, found by name, with Kid A shown as his child.
  detail = await openStudent(page, kidB);
  await detail.getByRole("button", { name: "Add guardian", exact: true }).click();
  add = page.getByRole("dialog", { name: `Add a guardian for ${kidB}` });
  await add.getByRole("searchbox", { name: "Search guardians" }).fill(one);
  const result = add.getByRole("button").filter({ hasText: one });
  await expect(result).toContainText(`Children: ${kidA}`);
  await result.click();
  await expect(add.getByText(`Chosen: ${one}`)).toBeVisible();
  await add.getByLabel("Relation").selectOption({ label: "Father" });
  await add.getByRole("button", { name: "Add guardian", exact: true }).click();
  await expect(add).toBeHidden();

  const siblingCard = detail.getByRole("listitem").filter({ hasText: one });
  await expect(siblingCard).toContainText(`Also guardian of: ${kidA}`);

  // 4. His parent login.
  await page
    .getByRole("group", { name: `Actions for ${one}` })
    .getByRole("button", { name: "Link login", exact: true })
    .click();
  const linkLogin = page.getByRole("dialog", { name: "Link a parent login" });
  await linkLogin.getByLabel("Parent account").selectOption({ label: `${E2E_PARENT_NAME} (${E2E_PARENT})` });
  await linkLogin.getByRole("button", { name: "Link login", exact: true }).click();
  await expect(linkLogin).toBeHidden();
  await expect(siblingCard.getByText(E2E_PARENT, { exact: true })).toBeVisible();

  const [guardianOne] = (await api.list<GuardianRow>(`guardians/?search=${encodeURIComponent(one)}`)).filter(
    (guardian) => guardian.full_name === one,
  );
  const fetched = await api.get<GuardianRow>(`guardians/${guardianOne.id}/`);
  expect(fetched.user?.email).toBe(E2E_PARENT);
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();

  // 5. Back on Kid A: unlink the payer, so Kid A has no fee payer.
  detail = await openStudent(page, kidA);
  await page
    .getByRole("group", { name: `Actions for ${two}` })
    .getByRole("button", { name: "Unlink", exact: true })
    .click();
  const unlink = page.getByRole("dialog", { name: `Unlink ${two} from ${kidA}?` });
  await expect(unlink).toContainText(`${kidA} will have no fee payer.`);
  await unlink.getByRole("button", { name: "Unlink", exact: true }).click();
  await expect(unlink).toBeHidden();
  await expect(detail.getByText("No fee payer", { exact: true })).toBeVisible();
  await expect(detail.getByRole("listitem").filter({ hasText: two })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();

  // The guardian list, from the Students header: delete the unlinked guardian.
  await main.getByRole("link", { name: "Guardians" }).click();
  await expect(page).toHaveURL(atPath("/admin/students/guardians"));
  await main.getByRole("searchbox", { name: "Search guardians" }).fill(two);
  await expect(page).toHaveURL((url) => url.searchParams.get("search") === two);
  const row = main.getByRole("row").filter({ hasText: two });
  await row.click();
  const guardianDialog = page.getByRole("dialog", { name: two });
  const remove = guardianDialog.getByRole("button", { name: "Delete", exact: true });
  await expect(remove).toBeEnabled();
  await remove.click();
  const confirm = page.getByRole("dialog", { name: `Delete ${two}?` });
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(guardianDialog).toBeHidden();
  await expect(row).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("guardian screens fit a phone", async ({ page }) => {
    test.setTimeout(90_000);
    const kid = `E2E Kid P ${RUN}`;
    const guardianName = `E2E Guardian Phone ${RUN}`;

    await signIn(page, E2E_ADMIN);
    cleanUp = true;
    const student = await createStudent(page, kid, `E2E-G-${RUN}-P`);
    await adminApi(page).create("guardian-links/", {
      student: student.id,
      relation: "mother",
      pays_fees: true,
      teachers_may_contact: true,
      new_guardian: { full_name: guardianName, phone: `09${RUN}33` },
    });

    async function fitsDialog(dialog: Locator, what: string) {
      expect(await fitsWidth(page), `${what}: the page fits`).toBe(true);
      const box = await dialog.boundingBox();
      expect(box, `${what}: the dialog is on screen`).not.toBeNull();
      expect(box!.width, `${what}: the dialog fits`).toBeLessThanOrEqual(390);
    }

    // The student dialog with its Guardians section.
    const detail = await openStudent(page, kid);
    await expect(detail.getByRole("listitem").filter({ hasText: guardianName })).toBeVisible();
    await expect(page.getByRole("group", { name: `Actions for ${guardianName}` })).toBeVisible();
    await fitsDialog(detail, "student dialog");

    // "Add guardian", in both modes.
    await detail.getByRole("button", { name: "Add guardian", exact: true }).click();
    const add = page.getByRole("dialog", { name: `Add a guardian for ${kid}` });
    await add.getByRole("searchbox", { name: "Search guardians" }).fill(guardianName);
    await expect(add.getByRole("button").filter({ hasText: guardianName })).toContainText("Already linked");
    await fitsDialog(add, "add guardian, existing");
    await add.getByRole("button", { name: "Add a new guardian" }).click();
    await expect(add.getByRole("textbox", { name: "Phone" })).toBeVisible();
    await fitsDialog(add, "add guardian, new");
    await add.getByRole("button", { name: "Cancel" }).click();
    await expect(add).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();

    // The guardian list.
    const main = page.getByRole("main");
    await page.goto("/admin/students/guardians");
    await expect(main.getByRole("row").nth(1)).toBeVisible();
    expect(await fitsWidth(page), "guardian list fits").toBe(true);
    await main.getByRole("searchbox", { name: "Search guardians" }).fill(guardianName);
    await expect(main.getByRole("row").filter({ hasText: guardianName })).toBeVisible();
    expect(await fitsWidth(page), "searched guardian list fits").toBe(true);
  });
});
