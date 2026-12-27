// The Academics page's Subjects & curriculum and Teacher allocation tabs,
// driven with a real QueryClient and a mocked fetch: what each tab shows, what
// each change sends, and how the API's refusals show up.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type {
  AcademicYear,
  CurriculumEntry,
  Grade,
  PersonOption,
  Section,
  Subject,
  TeachingAssignment,
} from "@/types/api";

import AcademicsPage from "./page";

const nav = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/academics",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const current: AcademicYear = {
  id: 1,
  name: "2026–2027",
  name_my: "",
  start_date: "2026-06-01",
  end_date: "2027-03-31",
  is_current: true,
};
const grade5: Grade = { id: 5, name: "Grade 5", name_my: "ပဉ္စမတန်း", order: 5 };
const grade6: Grade = { id: 6, name: "Grade 6", name_my: "", order: 6 };
const maths: Subject = { id: 31, name: "Mathematics", name_my: "သင်္ချာ", code: "MAT" };
const english: Subject = { id: 32, name: "English", name_my: "", code: "" };

function entry(id: number, grade: Grade, subject: Subject): CurriculumEntry {
  return {
    id,
    academic_year: 1,
    grade: grade.id,
    subject: subject.id,
    subject_name: subject.name,
    subject_name_my: subject.name_my || subject.name,
  };
}

const sectionA: Section = {
  id: 21,
  academic_year: 1,
  grade: 5,
  name: "A",
  name_my: "",
  room: "",
  class_teacher: 7,
  grade_name: "Grade 5",
  grade_name_my: "ပဉ္စမတန်း",
  class_teacher_name: "Daw Hla",
  class_teacher_is_active: false,
  display_name: "Grade 5 A",
  display_name_my: "ပဉ္စမတန်း A",
};
const sectionB: Section = {
  ...sectionA,
  id: 22,
  grade: 6,
  name: "B",
  class_teacher: null,
  grade_name: "Grade 6",
  grade_name_my: "Grade 6",
  class_teacher_name: null,
  class_teacher_is_active: null,
  display_name: "Grade 6 B",
  display_name_my: "Grade 6 B",
};
const mathsForA: TeachingAssignment = {
  id: 41,
  academic_year: 1,
  section: 21,
  subject: 31,
  teacher: 7,
  section_name: "Grade 5 A",
  section_name_my: "ပဉ္စမတန်း A",
  subject_name: "Mathematics",
  subject_name_my: "သင်္ချာ",
  teacher_name: "Daw Hla",
  teacher_is_active: false,
};
const teachers: PersonOption[] = [
  { id: 8, full_name: "U Ba", email: "ba@demo.test" },
  { id: 9, full_name: "Daw Mya", email: "mya@demo.test" },
];

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

type Data = {
  grades: Grade[];
  subjects: Subject[];
  curriculum: CurriculumEntry[];
  sections: Section[];
  assignments: TeachingAssignment[];
};
type Write = (url: string, method: string, body: unknown) => Promise<Response> | undefined;

/** Milliseconds before a teaching-assignments GET answers (0: at once). */
const slow = { assignments: 0 };

/** When set, answers every curriculum GET instead of the stub's one-page list (e.g. to split it into pages). */
const curriculumPages: { answer: ((url: string) => Promise<Response>) | null } = { answer: null };

/** Teaching-assignment writes change the stub's assignments, like the API (ids from 100). */
function writeAssignment(all: Data, url: string, method: string, body: Record<string, number>): Promise<Response> {
  const id = Number(url.split("/").at(-2));
  if (method === "DELETE") {
    all.assignments = all.assignments.filter((row) => row.id !== id);
    return json(204, null);
  }
  const teacher = teachers.find((person) => person.id === body.teacher)!;
  if (method === "PATCH") {
    all.assignments = all.assignments.map((row) =>
      row.id === id ? { ...row, teacher: teacher.id, teacher_name: teacher.full_name, teacher_is_active: true } : row,
    );
    return json(200, all.assignments.find((row) => row.id === id));
  }
  const subject = [english, maths].find((item) => item.id === body.subject)!;
  const created: TeachingAssignment = {
    ...mathsForA,
    id: 100 + all.assignments.length,
    section: body.section,
    subject: subject.id,
    subject_name: subject.name,
    subject_name_my: subject.name_my || subject.name,
    teacher: teacher.id,
    teacher_name: teacher.full_name,
    teacher_is_active: true,
  };
  all.assignments = [...all.assignments, created];
  return json(201, created);
}

/**
 * GETs answer from `data` (filtered like the API). Writes go to `write`
 * first; if it returns undefined, teaching-assignment writes update the stub
 * and others answer 200 with the body sent.
 */
function stubApi(data: Partial<Data> = {}, write?: Write) {
  const all: Data = {
    grades: [grade5, grade6],
    subjects: [english, maths],
    curriculum: [entry(51, grade5, english), entry(52, grade5, maths), entry(53, grade6, maths)],
    sections: [sectionA, sectionB],
    assignments: [mathsForA],
    ...data,
  };
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      const answer = write?.(url, method, body);
      if (answer) return answer;
      if (url.startsWith("/api/admin/teaching-assignments/")) return writeAssignment(all, url, method, body ?? {});
      return json(method === "DELETE" ? 204 : 200, method === "DELETE" ? null : body);
    }
    const [path, qs] = url.split("?");
    const params = new URLSearchParams(qs);
    const grade = params.get("grade");
    const section = params.get("section");
    if (path === "/api/admin/academic-years/") return json(200, page([current]));
    if (path === "/api/admin/grades/") return json(200, page(all.grades));
    if (path === "/api/admin/subjects/") return json(200, page(all.subjects));
    if (path === "/api/admin/sections/") return json(200, page(all.sections));
    if (path === "/api/admin/curriculum/" && curriculumPages.answer) return curriculumPages.answer(url);
    if (path === "/api/admin/curriculum/")
      return json(200, page(all.curriculum.filter((row) => !grade || row.grade === Number(grade))));
    if (path === "/api/admin/teaching-assignments/") {
      // Read now: the answer is what the server had when the request arrived.
      const answer = page(all.assignments.filter((row) => !section || row.section === Number(section)));
      if (slow.assignments === 0) return json(200, answer);
      return new Promise<Response>((resolve) =>
        setTimeout(() => resolve(new Response(JSON.stringify(answer), { status: 200 })), slow.assignments),
      );
    }
    if (path === "/api/admin/teacher-options/") return json(200, teachers);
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

function requested(fetchMock: ReturnType<typeof stubApi>, url: string): boolean {
  return fetchMock.mock.calls.some(([called]) => called === url);
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  nav.search = "";
  slow.assignments = 0;
  curriculumPages.answer = null;
  window.history.replaceState(null, "", "/admin/academics");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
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
          <AcademicsPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

/** Buttons whose text (visible plus screen-reader-only) starts with `name`. */
function buttons(name: string, scope: ParentNode = document): HTMLButtonElement[] {
  return Array.from(scope.querySelectorAll("button")).filter((b) => b.textContent?.trim().startsWith(name));
}

function button(name: string, scope: ParentNode = document): HTMLButtonElement {
  const found = buttons(name, scope);
  if (found.length === 0) throw new Error(`No button "${name}"`);
  return found[0];
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error("No dialog");
  return found;
}

function row(text: string): HTMLElement {
  const found = Array.from(host.querySelectorAll<HTMLElement>("tbody tr")).find((tr) => tr.textContent?.includes(text));
  if (!found) throw new Error(`No row with "${text}"`);
  return found;
}

/** The input or select labelled `label` inside the dialog. */
function field(label: string): HTMLInputElement | HTMLSelectElement {
  const labelEl = Array.from(dialog().querySelectorAll("label")).find((l) => l.textContent?.startsWith(label));
  if (!labelEl) throw new Error(`No field "${label}"`);
  return document.getElementById(labelEl.htmlFor) as HTMLInputElement | HTMLSelectElement;
}

/** The error text linked to a field through aria-describedby (not its hint). */
function errorFor(input: HTMLElement): string | null {
  const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
  const errorId = ids.find((id) => id.endsWith("-error"));
  return errorId ? (document.getElementById(errorId)?.textContent ?? null) : null;
}

/** The control whose aria-label is exactly `label`. */
function labelled<T extends HTMLElement>(label: string): T {
  const found = host.querySelector<T>(`[aria-label="${label}"]`);
  if (!found) throw new Error(`No control labelled "${label}"`);
  return found;
}

/** The select whose <label> text is `label`, outside dialogs. */
function pageSelect(label: string): HTMLSelectElement {
  const labelEl = Array.from(host.querySelectorAll("label")).find((l) => l.textContent === label);
  if (!labelEl) throw new Error(`No select "${label}"`);
  return document.getElementById(labelEl.htmlFor) as HTMLSelectElement;
}

function type(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setValue = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

async function choose(select: HTMLSelectElement, value: string) {
  type(select, value);
  await flush();
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

describe("Academics page: Subjects & curriculum tab", () => {
  it("lists the subjects with their Burmese name and code", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    await renderPage();

    expect(row("Mathematics").textContent).toContain("သင်္ချာ");
    expect(row("Mathematics").textContent).toContain("MAT");
    expect(requested(fetchMock, "/api/admin/curriculum/?academic_year=1")).toBe(true);
  });

  it("creates a subject with the Burmese name left blank", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Add subject"));
    type(field("Subject name"), "Science");
    type(field("Code"), "SCI");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/subjects/", method: "POST", body: { name: "Science", name_my: "", code: "SCI" } },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("edits a subject and shows a taken code on the code field", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi({}, () => json(400, { code: ["A subject with this code already exists."] }));
    await renderPage("my");

    await click(button("ပြင်မည်", row("Mathematics")));
    type(field("ကုဒ်"), "ENG");
    await click(button("သိမ်းမည်", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/subjects/31/", method: "PATCH", body: { name: "Mathematics", name_my: "သင်္ချာ", code: "ENG" } },
    ]);
    expect(errorFor(field("ကုဒ်"))).toBe(my.admin.academics.messages.subjectCodeTaken);
  });

  it("deletes a subject after the confirmation", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Delete", row("English")));
    expect(dialog().textContent).toContain("Delete English?");
    await click(button("Delete", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/subjects/32/", method: "DELETE", body: undefined }]);
  });

  it("asks for subjects first when the school has none", async () => {
    nav.search = "tab=subjects";
    stubApi({ subjects: [], curriculum: [] });
    await renderPage();

    expect(host.textContent).toContain("Add your subjects first");
    expect(host.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it("asks for grades first before showing the curriculum", async () => {
    nav.search = "tab=subjects";
    stubApi({ grades: [], curriculum: [] });
    await renderPage();

    expect(host.textContent).toContain("Add your grades first");
    expect(host.querySelector('a[href="/admin/academics?tab=classes"]')).not.toBeNull();
    expect(host.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it("ticks each grade's subjects and saves only the changed grades, in grade order", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    await renderPage();

    const save = button("Save changes");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(labelled<HTMLInputElement>("Mathematics for Grade 5").checked).toBe(true);
    expect(labelled<HTMLInputElement>("English for Grade 6").checked).toBe(false);

    // Grade 6 first, then Grade 5: the saves still go in grade order.
    await click(labelled("English for Grade 6"));
    await click(labelled("English for Grade 5"));
    expect(labelled<HTMLInputElement>("English for Grade 6").checked).toBe(true);
    expect(save.getAttribute("aria-disabled")).toBe("false");
    await click(save);

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/curriculum/", method: "PUT", body: { academic_year: 1, grade: 5, subjects: [31] } },
      { url: "/api/admin/curriculum/", method: "PUT", body: { academic_year: 1, grade: 6, subjects: [31, 32] } },
    ]);
    expect(host.textContent).toContain("Changes saved.");
  });

  it("does not save a grade that was changed back", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    await renderPage();

    await click(labelled("English for Grade 5"));
    await click(labelled("English for Grade 5"));
    expect(button("Save changes").getAttribute("aria-disabled")).toBe("true");
    expect(writes(fetchMock)).toEqual([]);
  });

  it("stops at the first refused grade and shows why, in Burmese", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi({}, () =>
      json(400, { detail: "Remove the teacher assignments for the removed subjects first." }),
    );
    await renderPage("my");

    // Burmese names through the display rule; English has no Burmese name.
    await click(labelled("ပဉ္စမတန်း အတွက် သင်္ချာ"));
    await click(labelled("Grade 6 အတွက် English"));
    await click(button("ပြောင်းလဲမှုများကို သိမ်းမည်"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/curriculum/", method: "PUT", body: { academic_year: 1, grade: 5, subjects: [32] } },
    ]);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      `ပဉ္စမတန်း- ${my.admin.academics.messages.curriculumHasTeachers}`,
    );
    // The unsaved ticks stay, so the admin can fix and retry.
    expect(labelled<HTMLInputElement>("ပဉ္စမတန်း အတွက် သင်္ချာ").checked).toBe(false);
  });

  it("loads every page of the curriculum, so a save keeps the subjects from page 2", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    // DRF's `next` is an absolute URL; the second page holds Grade 5's Mathematics and Grade 6's row.
    curriculumPages.answer = (url) =>
      url.includes("page=2")
        ? json(200, { count: 3, next: null, previous: "x", results: [entry(52, grade5, maths), entry(53, grade6, maths)] })
        : json(200, {
            count: 3,
            next: "http://localhost:8100/api/admin/curriculum/?academic_year=1&page=2",
            previous: null,
            results: [entry(51, grade5, english)],
          });
    await renderPage();

    expect(requested(fetchMock, "/api/admin/curriculum/?academic_year=1&page=2")).toBe(true);
    expect(labelled<HTMLInputElement>("Mathematics for Grade 5").checked).toBe(true);
    expect(labelled<HTMLInputElement>("Mathematics for Grade 6").checked).toBe(true);

    await click(labelled("English for Grade 5"));
    await click(labelled("English for Grade 6"));
    await click(button("Save changes"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/curriculum/", method: "PUT", body: { academic_year: 1, grade: 5, subjects: [31] } },
      { url: "/api/admin/curriculum/", method: "PUT", body: { academic_year: 1, grade: 6, subjects: [31, 32] } },
    ]);
  });

  it("refuses to save while the curriculum list is incomplete", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    // The API says 5 rows but sends 3 and no next page.
    curriculumPages.answer = () =>
      json(200, {
        count: 5,
        next: null,
        previous: null,
        results: [entry(51, grade5, english), entry(52, grade5, maths), entry(53, grade6, maths)],
      });
    await renderPage();

    await click(labelled("English for Grade 6"));
    const save = button("Save changes");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(host.textContent).toContain(en.admin.academics.curriculum.notLoaded);
    await click(save);

    expect(writes(fetchMock)).toEqual([]);
  });

  it("shows the load error, with nothing to save, when a later curriculum page fails", async () => {
    nav.search = "tab=subjects";
    const fetchMock = stubApi();
    curriculumPages.answer = (url) =>
      url.includes("page=2")
        ? json(500, { detail: "Server error." })
        : json(200, {
            count: 3,
            next: "http://localhost:8100/api/admin/curriculum/?academic_year=1&page=2",
            previous: null,
            results: [entry(51, grade5, english)],
          });
    await renderPage();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain(en.admin.academics.subjects.loadError);
    expect(host.querySelector('input[type="checkbox"]')).toBeNull();
    expect(buttons("Save changes")).toEqual([]);
    expect(writes(fetchMock)).toEqual([]);
  });
});

describe("Academics page: Teacher allocation tab", () => {
  it("lists the first section's curriculum subjects with their teachers", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();

    expect(pageSelect("Section").value).toBe("21");
    expect(requested(fetchMock, "/api/admin/curriculum/?academic_year=1&grade=5")).toBe(true);
    expect(requested(fetchMock, "/api/admin/teaching-assignments/?academic_year=1&section=21")).toBe(true);

    const mathsSelect = labelled<HTMLSelectElement>("Teacher for Mathematics");
    const englishSelect = labelled<HTMLSelectElement>("Teacher for English");
    expect(englishSelect.value).toBe("");
    expect(englishSelect.selectedOptions[0].textContent).toBe("Not assigned");
    expect(Array.from(englishSelect.options, (option) => option.textContent)).toEqual([
      "Not assigned",
      "U Ba",
      "Daw Mya",
    ]);
    expect(mathsSelect.value).toBe("7");
  });

  it("keeps an inactive teacher as the current choice and warns about them", async () => {
    nav.search = "tab=allocation";
    stubApi();
    await renderPage();

    const mathsSelect = labelled<HTMLSelectElement>("Teacher for Mathematics");
    expect(mathsSelect.selectedOptions[0].textContent).toBe("Daw Hla (Teacher inactive)");
    const mathsRow = mathsSelect.closest("li")!;
    expect(mathsRow.textContent).toContain("Teacher inactive");
    expect(labelled<HTMLSelectElement>("Teacher for English").closest("li")!.textContent).not.toContain(
      "Teacher inactive",
    );
    // The class teacher, above the rows, has the same warning.
    const classTeacher = host.querySelector<HTMLElement>("[data-class-teacher]")!;
    expect(classTeacher.textContent).toContain("Daw Hla");
    expect(classTeacher.textContent).toContain("Teacher inactive");
  });

  it("stages a change until Save changes, then assigns the teacher", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();

    const save = button("Save changes");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await choose(labelled("Teacher for English"), "8");
    expect(writes(fetchMock)).toEqual([]);
    expect(host.textContent).toContain("Unsaved changes: English");
    expect(save.getAttribute("aria-disabled")).toBe("false");

    await click(save);

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/teaching-assignments/", method: "POST", body: { section: 21, subject: 32, teacher: 8 } },
    ]);
    expect(labelled<HTMLSelectElement>("Teacher for English").value).toBe("8");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(host.textContent).toContain("Changes saved.");
  });

  it("does nothing when Save changes is pressed with nothing changed", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();

    await choose(labelled("Teacher for Mathematics"), "9");
    await choose(labelled("Teacher for Mathematics"), "7");
    await click(button("Save changes"));

    expect(writes(fetchMock)).toEqual([]);
  });

  it("saves two changed rows one after the other, in row order", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();

    // Mathematics first, then English: the saves still follow the rows (English, Mathematics).
    await choose(labelled("Teacher for Mathematics"), "9");
    await choose(labelled("Teacher for English"), "8");
    await click(button("Save changes"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/teaching-assignments/", method: "POST", body: { section: 21, subject: 32, teacher: 8 } },
      { url: "/api/admin/teaching-assignments/41/", method: "PATCH", body: { teacher: 9 } },
    ]);
    expect(labelled<HTMLSelectElement>("Teacher for Mathematics").value).toBe("9");
    // The inactive teacher was replaced: no warning left on that row.
    expect(labelled<HTMLSelectElement>("Teacher for Mathematics").closest("li")!.textContent).not.toContain(
      "Teacher inactive",
    );
  });

  it("removes the assignment when set to Not assigned", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();

    await choose(labelled("Teacher for Mathematics"), "");
    await click(button("Save changes"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/teaching-assignments/41/", method: "DELETE", body: undefined },
    ]);
    expect(labelled<HTMLSelectElement>("Teacher for Mathematics").value).toBe("");
  });

  it("stops at a refused second row: keeps the first, shows the error on the second and keeps it staged", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi({}, (url, method) =>
      method === "PATCH" ? json(400, { subject: ["This subject isn't in this grade's curriculum for this year."] }) : undefined,
    );
    await renderPage();

    await choose(labelled("Teacher for English"), "8");
    await choose(labelled("Teacher for Mathematics"), "9");
    await click(button("Save changes"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/teaching-assignments/", method: "POST", body: { section: 21, subject: 32, teacher: 8 } },
      { url: "/api/admin/teaching-assignments/41/", method: "PATCH", body: { teacher: 9 } },
    ]);
    const englishSelect = labelled<HTMLSelectElement>("Teacher for English");
    const mathsSelect = labelled<HTMLSelectElement>("Teacher for Mathematics");
    expect(englishSelect.value).toBe("8");
    expect(errorFor(englishSelect)).toBeNull();
    expect(errorFor(mathsSelect)).toBe("This subject isn't in this grade's curriculum for this year.");
    expect(mathsSelect.value).toBe("9");
    expect(host.textContent).toContain("Unsaved changes: Mathematics");
    expect(button("Save changes").getAttribute("aria-disabled")).toBe("false");
  });

  it("waits for the refreshed assignments, so the next save uses their ids", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();
    slow.assignments = 500;

    await choose(labelled("Teacher for English"), "8");
    await choose(labelled("Teacher for Mathematics"), "");
    await click(button("Save changes"));

    // The writes are done, but the list hasn't come back: still saving, and changes wait.
    expect(writes(fetchMock)).toHaveLength(2);
    expect(button("Saving…").getAttribute("aria-disabled")).toBe("true");
    expect(labelled<HTMLSelectElement>("Teacher for English").getAttribute("aria-disabled")).toBe("true");
    await choose(labelled("Teacher for English"), "9");
    expect(labelled<HTMLSelectElement>("Teacher for English").value).toBe("8");

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    await flush();
    expect(host.textContent).toContain("Changes saved.");

    await choose(labelled("Teacher for English"), "9");
    await choose(labelled("Teacher for Mathematics"), "8");
    await click(button("Save changes"));

    // No second POST for English, and no PATCH of the deleted assignment 41.
    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/teaching-assignments/", method: "POST", body: { section: 21, subject: 32, teacher: 8 } },
      { url: "/api/admin/teaching-assignments/41/", method: "DELETE", body: undefined },
      { url: "/api/admin/teaching-assignments/101/", method: "PATCH", body: { teacher: 9 } },
      { url: "/api/admin/teaching-assignments/", method: "POST", body: { section: 21, subject: 31, teacher: 8 } },
    ]);
  });

  it("shows Saving… and keeps the staged choices while the changes are sent", async () => {
    nav.search = "tab=allocation";
    stubApi({}, () => new Promise<Response>(() => {}));
    await renderPage();

    const englishSelect = labelled<HTMLSelectElement>("Teacher for English");
    await choose(englishSelect, "8");
    await click(button("Save changes"));
    await choose(englishSelect, "9");

    expect(host.querySelector('[role="status"]')?.textContent).toBe("Saving…");
    expect(englishSelect.value).toBe("8");
    expect(englishSelect.getAttribute("aria-disabled")).toBe("true");
  });

  it("shows a refused change on its row, in Burmese", async () => {
    nav.search = "tab=allocation";
    stubApi({}, () => json(400, { subject: ["This subject already has a teacher in this section."] }));
    await renderPage("my");

    const englishSelect = labelled<HTMLSelectElement>("English အတွက် ဆရာ/ဆရာမ");
    await choose(englishSelect, "8");
    await click(button("ပြောင်းလဲမှုများကို သိမ်းမည်"));

    expect(errorFor(englishSelect)).toBe(my.admin.academics.messages.subjectHasTeacher);
    expect(englishSelect.value).toBe("8");
  });

  it("shows the chosen section's subjects", async () => {
    nav.search = "tab=allocation";
    const fetchMock = stubApi();
    await renderPage();

    await choose(pageSelect("Section"), "22");

    expect(requested(fetchMock, "/api/admin/curriculum/?academic_year=1&grade=6")).toBe(true);
    expect(labelled<HTMLSelectElement>("Teacher for Mathematics").value).toBe("");
    expect(host.querySelector('[aria-label="Teacher for English"]')).toBeNull();
    expect(host.querySelector<HTMLElement>("[data-class-teacher]")!.textContent).toContain("No class teacher");
  });

  it("asks for sections first when the year has none", async () => {
    nav.search = "tab=allocation";
    stubApi({ sections: [] });
    await renderPage();

    expect(host.textContent).toContain("Add sections to your grades first");
  });

  it("asks for the grade's subjects first, linking to the curriculum", async () => {
    nav.search = "tab=allocation&year=1";
    stubApi({ curriculum: [] });
    await renderPage();

    expect(host.textContent).toContain("Choose the subjects for Grade 5 first");
    expect(host.querySelector('a[href="/admin/academics?tab=subjects&year=1"]')).not.toBeNull();
  });
});
