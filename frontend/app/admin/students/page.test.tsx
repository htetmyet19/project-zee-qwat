// The Students page, driven with a real QueryClient and a mocked fetch: what
// the list shows, how filters land in the URL, what each dialog sends, and how
// the API's refusals show up (including errors on fields a dialog doesn't have).

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { AcademicYear, Grade, PersonOption, Section, Student } from "@/types/api";

import StudentsPage from "./page";

const nav = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/students",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A year well in the past, so the suggested dates don't depend on today:
// enrolment starts on the year's start, leaving defaults to the year's end.
const current: AcademicYear = {
  id: 1,
  name: "2020–2021",
  name_my: "",
  start_date: "2020-06-01",
  end_date: "2021-03-31",
  is_current: true,
};
const grade5: Grade = { id: 5, name: "Grade 5", name_my: "ပဉ္စမတန်း", order: 5 };
const sectionA: Section = {
  id: 21,
  academic_year: 1,
  grade: 5,
  name: "A",
  name_my: "",
  room: "",
  class_teacher: null,
  grade_name: "Grade 5",
  grade_name_my: "ပဉ္စမတန်း",
  class_teacher_name: null,
  class_teacher_is_active: null,
  display_name: "Grade 5 A",
  display_name_my: "ပဉ္စမတန်း A",
};
const sectionB: Section = { ...sectionA, id: 22, name: "B", display_name: "Grade 5 B", display_name_my: "ပဉ္စမတန်း B" };

const enrolled: Student = {
  id: 31,
  admission_no: "DPS-0001",
  full_name: "Aung Myat",
  name_my: "အောင်မြတ်",
  date_of_birth: "2010-04-02",
  gender: "male",
  admission_date: "2020-05-15",
  is_active: true,
  user: { id: 41, full_name: "Aung Myat", email: "aung@demo.test" },
  enrollment: {
    id: 51,
    academic_year: 1,
    section: 21,
    section_name: "Grade 5 A",
    section_name_my: "ပဉ္စမတန်း A",
    grade: 5,
    roll_no: 7,
    start_date: "2020-06-01",
    end_date: "2020-10-31",
  },
};
const unenrolled: Student = {
  id: 32,
  admission_no: "DPS-0002",
  full_name: "Hnin Wai",
  name_my: "",
  date_of_birth: "2011-01-20",
  gender: "female",
  admission_date: null,
  is_active: true,
  user: null,
  enrollment: null,
};
const accounts: PersonOption[] = [{ id: 42, full_name: "Hnin Wai", email: "hnin@demo.test" }];

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

type Data = { years: AcademicYear[]; students: Student[]; accounts: PersonOption[] };
type Write = (url: string, method: string, body: unknown) => Promise<Response> | undefined;

/** GETs answer from `data`; writes go to `write` (default: 200 with the body sent). */
function stubApi(data: Partial<Data> = {}, write?: Write) {
  const all: Data = { years: [current], students: [enrolled, unenrolled], accounts, ...data };
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      return write?.(url, method, body) ?? json(method === "DELETE" ? 204 : 200, method === "DELETE" ? null : body);
    }
    const path = url.split("?")[0];
    if (path === "/api/admin/academic-years/") return json(200, page(all.years));
    if (path === "/api/admin/grades/") return json(200, page([grade5]));
    if (path === "/api/admin/sections/") return json(200, page([sectionA, sectionB]));
    if (path === "/api/admin/students/") return json(200, page(all.students));
    if (path === "/api/admin/students/account-options/") return json(200, all.accounts);
    // The Guardians section in the student dialog.
    if (path === "/api/admin/guardian-links/") return json(200, page([]));
    const detail = /^\/api\/admin\/students\/(\d+)\/$/.exec(path);
    if (detail) {
      const student = all.students.find((s) => s.id === Number(detail[1]));
      return student ? json(200, student) : json(404, { detail: "Not found." });
    }
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function writes(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== "GET")
    .map(([url, init]) => ({
      url,
      method: init!.method,
      body: typeof init!.body === "string" ? JSON.parse(init!.body) : undefined,
    }));
}

function studentListUrls(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/admin/students/?") || url === "/api/admin/students/");
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  nav.search = "";
  window.history.replaceState(null, "", "/admin/students");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function flush() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function renderPage(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <StudentsPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function buttons(name: string, scope: ParentNode = document): HTMLButtonElement[] {
  return Array.from(scope.querySelectorAll("button")).filter((b) => b.textContent?.trim() === name);
}

function button(name: string, scope: ParentNode = document): HTMLButtonElement {
  const found = buttons(name, scope);
  if (found.length === 0) throw new Error(`No button "${name}"`);
  return found[0];
}

/** The topmost open dialog. */
function dialog(): HTMLElement {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  if (all.length === 0) throw new Error("No dialog");
  return all[all.length - 1];
}

function row(text: string): HTMLElement {
  const found = Array.from(host.querySelectorAll<HTMLElement>("tbody tr")).find((tr) => tr.textContent?.includes(text));
  if (!found) throw new Error(`No row with "${text}"`);
  return found;
}

/** The input or select labelled `label` inside `scope`. */
function field(label: string, scope: ParentNode = dialog()): HTMLInputElement | HTMLSelectElement {
  const labelEl = Array.from(scope.querySelectorAll("label")).find((l) => l.textContent?.startsWith(label));
  if (!labelEl) throw new Error(`No field "${label}"`);
  return document.getElementById(labelEl.htmlFor) as HTMLInputElement | HTMLSelectElement;
}

function errorFor(input: HTMLElement): string | null {
  const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
  const errorId = ids.find((id) => id.endsWith("-error"));
  return errorId ? (document.getElementById(errorId)?.textContent ?? null) : null;
}

function type(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setValue = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

async function openStudent(name: string) {
  await click(row(name));
  expect(dialog().textContent).toContain(name);
}

describe("Students page: list and filters", () => {
  it("lists students with their class in the current year, leaving badge, login and status", async () => {
    const fetchMock = stubApi();
    await renderPage();

    expect(host.querySelector("h1")?.textContent).toBe("Students");
    expect(studentListUrls(fetchMock)).toEqual(["/api/admin/students/?academic_year=1"]);
    const first = row("DPS-0001");
    expect(first.textContent).toContain("အောင်မြတ်");
    expect(first.textContent).toContain("Grade 5 A");
    expect(first.textContent).toContain("Left Oct 31, 2020");
    expect(first.textContent).toContain("aung@demo.test");
    expect(first.textContent).toContain("Active");
    const second = row("DPS-0002");
    expect(second.textContent).toContain("Not enrolled");
    expect(second.textContent).toContain("No login");
  });

  it("links to the guardian list from the header", async () => {
    stubApi();
    await renderPage();
    const link = Array.from(host.querySelectorAll("a")).find((a) => a.textContent?.trim() === "Guardians");
    expect(link?.getAttribute("href")).toBe("/admin/students/guardians");
  });

  it("shows the Burmese class name in Burmese", async () => {
    stubApi();
    await renderPage("my");
    expect(row("DPS-0001").textContent).toContain("ပဉ္စမတန်း A");
  });

  it("asks for the first student when the school has none", async () => {
    stubApi({ students: [] });
    await renderPage();
    expect(host.textContent).toContain("Create your first student");
    await click(button("Create student", host.querySelector("tbody")!));
    expect(dialog().textContent).toContain("Create student");
  });

  it("says no students match when a filter is set, and clears the filters", async () => {
    nav.search = "status=inactive&page=2";
    window.history.replaceState(null, "", "/admin/students?status=inactive&page=2");
    stubApi({ students: [] });
    await renderPage();

    expect(host.textContent).toContain("No students match these filters");
    await click(button("Clear filters"));
    expect(window.location.search).toBe("");
  });

  it("starts the section filter again when the grade changes", async () => {
    nav.search = "grade=5&section=21&page=3";
    window.history.replaceState(null, "", "/admin/students?grade=5&section=21&page=3");
    stubApi();
    await renderPage();

    type(field("Grade", host), "");
    expect(window.location.search).toBe("");
  });
});

describe("Students page: create and edit", () => {
  it("creates a student with the optional fields left blank", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Create student"));
    type(field("Admission number"), "DPS-0003");
    type(field("Full name"), "Su Su");
    type(field("Date of birth"), "2012-02-03");
    type(field("Gender"), "female");
    await click(button("Create student", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/students/",
        method: "POST",
        body: {
          admission_no: "DPS-0003",
          full_name: "Su Su",
          name_my: "",
          date_of_birth: "2012-02-03",
          gender: "female",
          admission_date: null,
          is_active: true,
        },
      },
    ]);
  });

  it("shows a taken admission number on its field, in Burmese", async () => {
    stubApi({}, () => json(400, { admission_no: ["A student with this admission number already exists."] }));
    await renderPage("my");

    await openStudent("Hnin Wai");
    await click(button(my.admin.academics.actions.edit, dialog()));
    await click(button(my.admin.academics.actions.save, dialog()));

    expect(errorFor(field(my.admin.students.form.admissionNo))).toBe(my.admin.academics.messages.admissionNoTaken);
  });
});

describe("Students page: enrolment", () => {
  it("enrols a student in the current year, starting on the year's first day by default", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await openStudent("Hnin Wai");
    await click(button("Enrol", dialog()));
    expect(dialog().textContent).toContain("Enrol in 2020–2021");
    expect((field("Start date") as HTMLInputElement).value).toBe("2020-06-01");
    type(field("Section"), "22");
    type(field("Roll number"), "3");
    await click(button("Enrol", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/enrollments/",
        method: "POST",
        body: { section: 22, roll_no: 3, start_date: "2020-06-01", student: 32 },
      },
    ]);
  });

  it("moves an existing enrolment with a PATCH", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await openStudent("Aung Myat");
    await click(button("Change section", dialog()));
    expect((field("Section") as HTMLSelectElement).value).toBe("21");
    type(field("Section"), "22");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/enrollments/51/", method: "PATCH", body: { section: 22, roll_no: 7, start_date: "2020-06-01" } },
    ]);
  });

  it("shows an error on the student (a field the form doesn't have) in the form's alert", async () => {
    stubApi({}, () => json(400, { student: ["This student is already enrolled in this year."] }));
    await renderPage("my");

    await openStudent("Hnin Wai");
    await click(button(my.admin.students.actions.enrol, dialog()));
    type(field(my.admin.students.enrol.section), "21");
    await click(button(my.admin.students.actions.enrol, dialog()));

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(my.admin.academics.messages.alreadyEnrolled);
  });

  it("hides Enrol for an inactive student but keeps Change section and Mark as left for an enrolled one", async () => {
    stubApi({
      students: [
        { ...unenrolled, is_active: false },
        { ...enrolled, is_active: false, enrollment: { ...enrolled.enrollment!, end_date: null } },
      ],
    });
    await renderPage();

    await openStudent("Hnin Wai");
    expect(buttons("Enrol", dialog())).toHaveLength(0);
    await click(button("Close", dialog()));

    await openStudent("Aung Myat");
    expect(buttons("Change section", dialog())).toHaveLength(1);
    expect(buttons("Mark as left", dialog())).toHaveLength(1);
  });

  it("says to set a current year first when there is none", async () => {
    stubApi({ years: [{ ...current, is_current: false }] });
    await renderPage();

    await openStudent("Hnin Wai");
    await click(button("Enrol", dialog()));
    expect(dialog().textContent).toContain("Set a current academic year first");
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/admin/academics");
  });
});

describe("Students page: leaving", () => {
  it("marks a student as left, suggesting the year's last day once the year is over", async () => {
    const fetchMock = stubApi({ students: [{ ...enrolled, enrollment: { ...enrolled.enrollment!, end_date: null } }] });
    await renderPage();

    await openStudent("Aung Myat");
    await click(button("Mark as left", dialog()));
    expect((field("Left school on") as HTMLInputElement).value).toBe("2021-03-31");
    expect(buttons("Clear leaving date", dialog())).toHaveLength(0);
    await click(button("Save leaving date", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/enrollments/51/", method: "PATCH", body: { end_date: "2021-03-31" } },
    ]);
  });

  it("clears a leaving date", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await openStudent("Aung Myat");
    await click(button("Change leaving date", dialog()));
    expect((field("Left school on") as HTMLInputElement).value).toBe("2020-10-31");
    await click(button("Clear leaving date", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/enrollments/51/", method: "PATCH", body: { end_date: null } }]);
  });

  it("shows a leaving date before the start on the date field", async () => {
    stubApi({}, () => json(400, { end_date: ["The leaving date can't be before the start date."] }));
    await renderPage();

    await openStudent("Aung Myat");
    await click(button("Change leaving date", dialog()));
    await click(button("Save leaving date", dialog()));

    expect(errorFor(field("Left school on"))).toBe("The leaving date can't be before the start date.");
  });
});

describe("Students page: account and delete", () => {
  it("links an account chosen from the unlinked student accounts", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await openStudent("Hnin Wai");
    await click(button("Link account", dialog()));
    type(field("Student account"), "42");
    await click(button("Link account", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/students/32/link-account/", method: "POST", body: { user: 42 } },
    ]);
  });

  it("points to Users when there are no unlinked student accounts", async () => {
    stubApi({ accounts: [] });
    await renderPage();

    await openStudent("Hnin Wai");
    await click(button("Link account", dialog()));
    expect(dialog().textContent).toContain("No unlinked student accounts. Create one in Users");
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/admin/users");
  });

  it("unlinks the account after the confirmation", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await openStudent("Aung Myat");
    await click(button("Unlink account", dialog()));
    expect(dialog().textContent).toContain("Unlink aung@demo.test?");
    await click(button("Unlink account", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/students/31/unlink-account/", method: "POST", body: undefined },
    ]);
  });

  it("deletes a student and closes their dialog", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await openStudent("Hnin Wai");
    await click(button("Delete", dialog()));
    expect(dialog().textContent).toContain("Delete Hnin Wai?");
    await click(button("Delete", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/students/32/", method: "DELETE", body: undefined }]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("names guardian links when a student can't be deleted", async () => {
    const fetchMock = stubApi({}, () =>
      json(400, {
        detail: "Can't delete this student. It is still used by: enrollment (1), guardian link (2)",
        used_by: { enrollment: 1, guardianlink: 2 },
      }),
    );
    await renderPage();

    await openStudent("Aung Myat");
    await click(button("Delete", dialog()));
    await click(button("Delete", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/students/31/", method: "DELETE", body: undefined }]);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(
      "Can't delete this. It is still used by: enrolments (1), guardian links (2)",
    );
  });
});
