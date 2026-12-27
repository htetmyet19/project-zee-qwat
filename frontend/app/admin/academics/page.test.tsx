// The Academics page's Years and Grades & sections tabs, driven with a real
// QueryClient and a mocked fetch: what each tab lists, what each form sends,
// and how the API's refusals show up.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { AcademicYear, Grade, PersonOption, Section, Term } from "@/types/api";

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
const previous: AcademicYear = {
  id: 2,
  name: "2025–2026",
  name_my: "",
  start_date: "2025-06-01",
  end_date: "2026-03-31",
  is_current: false,
};
const term1: Term = {
  id: 11,
  academic_year: 1,
  name: "Term 1",
  name_my: "ပထမ စာသင်ကာလ",
  start_date: "2026-06-01",
  end_date: "2026-09-30",
};
const grade5: Grade = { id: 5, name: "Grade 5", name_my: "ပဉ္စမတန်း", order: 5 };
const sectionA: Section = {
  id: 21,
  academic_year: 1,
  grade: 5,
  name: "A",
  name_my: "",
  room: "201",
  class_teacher: 7,
  grade_name: "Grade 5",
  grade_name_my: "ပဉ္စမတန်း",
  class_teacher_name: "Daw Hla",
  class_teacher_is_active: false,
  display_name: "Grade 5 A",
  display_name_my: "ပဉ္စမတန်း A",
};
const teachers: PersonOption[] = [{ id: 8, full_name: "U Ba", email: "ba@demo.test" }];

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

type Data = { years: AcademicYear[]; terms: Term[]; grades: Grade[]; sections: Section[] };
type Write = (url: string, method: string, body: unknown) => Promise<Response> | undefined;

/** GETs answer from `data`; writes go to `write` (default: 200 with the body sent). */
function stubApi(data: Partial<Data> = {}, write?: Write) {
  const all: Data = { years: [current, previous], terms: [term1], grades: [grade5], sections: [sectionA], ...data };
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      return write?.(url, method, body) ?? json(method === "DELETE" ? 204 : 200, method === "DELETE" ? null : body);
    }
    const path = url.split("?")[0];
    if (path === "/api/admin/academic-years/") return json(200, page(all.years));
    if (path === "/api/admin/terms/") return json(200, page(all.terms));
    if (path === "/api/admin/grades/") return json(200, page(all.grades));
    if (path === "/api/admin/sections/") return json(200, page(all.sections));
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

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  nav.search = "";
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

describe("Academics page: Years tab", () => {
  it("lists the years, badges the current one and offers Set as current only on the others", async () => {
    stubApi();
    await renderPage();

    expect(host.querySelector("h1")?.textContent).toBe("Academics");
    expect(row("2026–2027").textContent).toContain("Current");
    expect(buttons("Set as current", row("2026–2027"))).toHaveLength(0);
    expect(buttons("Set as current", row("2025–2026"))).toHaveLength(1);
    expect(row("2025–2026").textContent).not.toContain("Current");
  });

  it("sets a year as current after the confirmation", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Set as current", row("2025–2026")));
    expect(dialog().textContent).toContain("Students, classes and teachers will use 2025–2026 as the current year.");
    await click(button("Set as current", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/academic-years/2/set-current/", method: "POST", body: undefined },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("shows the create-year empty state when the school has no years", async () => {
    stubApi({ years: [] });
    await renderPage();

    expect(host.textContent).toContain("Create an academic year first");
    await click(button("Add year", host.querySelector("tbody")!));
    expect(dialog().textContent).toContain("Add year");
  });

  it("creates a year with the Burmese name left blank", async () => {
    const fetchMock = stubApi({ years: [] });
    await renderPage();

    await click(button("Add year"));
    type(field("Name"), "2027–2028");
    type(field("Start date"), "2027-06-01");
    type(field("End date"), "2028-03-31");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/academic-years/",
        method: "POST",
        body: { name: "2027–2028", name_my: "", start_date: "2027-06-01", end_date: "2028-03-31" },
      },
    ]);
  });

  it("shows a refused date change in the year form", async () => {
    stubApi({}, () =>
      json(400, { detail: "Some terms or enrolments fall outside these dates. Change them first." }),
    );
    await renderPage("my");

    await click(button("ပြင်မည်", row("2026–2027")));
    type(field("ပြီးဆုံးသည့်ရက်"), "2026-12-31");
    await click(button("သိမ်းမည်", dialog()));

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(my.admin.academics.messages.yearDatesExcludeRecords);
  });

  it("lists a blocked delete's records, in the API's order", async () => {
    stubApi({}, (url, method) =>
      method === "DELETE"
        ? json(400, {
            detail: "Can't delete this academic year. It is still used by: terms (3), sections (2).",
            used_by: { section: 2, term: 3 },
          })
        : undefined,
    );
    await renderPage();

    await click(button("Delete", row("2025–2026")));
    await click(button("Delete", dialog()));

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(
      "Can't delete this. It is still used by: terms (3), sections (2)",
    );
  });
});

describe("Academics page: Terms dialog", () => {
  it("lists a year's terms and puts the server's refusal on the field", async () => {
    const fetchMock = stubApi({}, (url, method) =>
      method === "POST" && url === "/api/admin/terms/"
        ? json(400, { start_date: ["This term overlaps another term in this year."] })
        : undefined,
    );
    await renderPage();

    await click(button("Terms", row("2026–2027")));
    expect(dialog().textContent).toContain("Terms of 2026–2027");
    expect(dialog().textContent).toContain("Term 1");
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/admin/terms/?academic_year=1")).toBe(true);

    await click(button("Add term", dialog()));
    type(field("Term name"), "Term 2");
    type(field("Start date"), "2026-09-15");
    type(field("End date"), "2026-12-31");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/terms/",
        method: "POST",
        body: { academic_year: 1, name: "Term 2", name_my: "", start_date: "2026-09-15", end_date: "2026-12-31" },
      },
    ]);
    expect(errorFor(field("Start date"))).toBe("This term overlaps another term in this year.");

    await click(button("Back to terms", dialog()));
    expect(dialog().textContent).toContain("Terms of 2026–2027");
    expect(button("Add term", dialog())).toBeTruthy();
  });

  it("edits a term without sending its year, then goes back to the list", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Terms", row("2026–2027")));
    await click(button("Edit", dialog()));
    type(field("Term name"), "First term");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/terms/11/",
        method: "PATCH",
        body: { name: "First term", name_my: "ပထမ စာသင်ကာလ", start_date: "2026-06-01", end_date: "2026-09-30" },
      },
    ]);
    expect(dialog().textContent).toContain("Terms of 2026–2027");
  });

  it("deletes a term after the confirmation", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Terms", row("2026–2027")));
    await click(button("Delete", dialog()));
    expect(dialog().textContent).toContain("Delete Term 1?");
    await click(button("Delete", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/terms/11/", method: "DELETE", body: undefined }]);
    expect(dialog().textContent).toContain("Terms of 2026–2027");
  });
});

describe("Academics page: Grades & sections tab", () => {
  it("shows each grade with its sections for the selected year", async () => {
    nav.search = "tab=classes";
    const fetchMock = stubApi();
    await renderPage();

    const yearSelect = host.querySelector("select") as HTMLSelectElement;
    expect(yearSelect.selectedOptions[0].textContent).toBe("2026–2027 (current)");
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/admin/sections/?academic_year=1")).toBe(true);

    expect(host.textContent).toContain("Grade 5");
    expect(host.textContent).toContain("Grade 5 A");
    expect(host.textContent).toContain("Daw Hla");
    expect(host.textContent).toContain("Teacher inactive");
    expect(host.textContent).toContain("Room 201");
  });

  it("uses the Burmese section label in Burmese", async () => {
    nav.search = "tab=classes";
    stubApi();
    await renderPage("my");

    expect(host.textContent).toContain("ပဉ္စမတန်း A");
  });

  it("opens on the year in the URL", async () => {
    nav.search = "tab=classes&year=2";
    const fetchMock = stubApi();
    await renderPage();

    expect((host.querySelector("select") as HTMLSelectElement).value).toBe("2");
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/admin/sections/?academic_year=2")).toBe(true);
  });

  it("asks for grades first when the school has none", async () => {
    nav.search = "tab=classes";
    stubApi({ grades: [], sections: [] });
    await renderPage();

    expect(host.textContent).toContain("Add your grades first");
  });

  it("asks for a year first when the school has none", async () => {
    nav.search = "tab=classes";
    stubApi({ years: [] });
    await renderPage();

    expect(host.textContent).toContain("Create an academic year first");
    expect(host.querySelector('a[href="/admin/academics?tab=years"]')).not.toBeNull();
  });

  it("creates a section with its grade and year", async () => {
    nav.search = "tab=classes";
    const fetchMock = stubApi({ sections: [] });
    await renderPage();

    await click(button("Add section"));
    type(field("Section name"), "B");
    type(field("Class teacher"), "8");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/sections/",
        method: "POST",
        body: { academic_year: 1, grade: 5, name: "B", name_my: "", room: "", class_teacher: 8 },
      },
    ]);
  });

  it("keeps an inactive class teacher selectable when editing, and sends only the editable fields", async () => {
    nav.search = "tab=classes";
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Edit", host.querySelector("li")!));
    const teacher = field("Class teacher") as HTMLSelectElement;
    expect(teacher.value).toBe("7");
    expect(teacher.selectedOptions[0].textContent).toBe("Daw Hla (Teacher inactive)");
    type(field("Room"), "202");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/sections/21/",
        method: "PATCH",
        body: { name: "A", name_my: "", room: "202", class_teacher: 7 },
      },
    ]);
  });

  it("shows the section name rule on the name field", async () => {
    nav.search = "tab=classes";
    stubApi({}, () => json(400, { name: ["This grade already has a section with this name in this year."] }));
    await renderPage("my");

    await click(button("အတန်းခွဲ ထည့်မည်"));
    type(field("အတန်းခွဲ အမည်"), "A");
    await click(button("သိမ်းမည်", dialog()));

    expect(errorFor(field("အတန်းခွဲ အမည်"))).toBe(my.admin.academics.messages.sectionNameTaken);
  });

  it("adds a grade with its order", async () => {
    nav.search = "tab=classes";
    const fetchMock = stubApi();
    await renderPage();

    await click(button("Add grade"));
    type(field("Name"), "Grade 6");
    type(field("Order"), "6");
    await click(button("Save", dialog()));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/grades/", method: "POST", body: { name: "Grade 6", name_my: "", order: 6 } },
    ]);
  });
});
