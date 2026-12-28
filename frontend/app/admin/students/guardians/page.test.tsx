// The guardian list, driven with a real QueryClient and a mocked fetch: what
// the table shows, how search and page live in the URL, the empty, no-access
// and error states, and the guardian dialog (students, actions, delete).

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import { setTestUrl } from "@/test/url-navigation-mock";
import type { Guardian } from "@/types/guardians";

import GuardiansPage from "./page";

vi.mock("next/navigation", async () =>
  (await import("@/test/url-navigation-mock")).createNavigationMock("/admin/students/guardians"),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = "/admin/students/guardians";

const mya: Guardian = {
  id: 5,
  full_name: "Daw Mya Mya",
  name_my: "ဒေါ်မြမြ",
  phone: "09123456789",
  email: "",
  user: { id: 52, full_name: "Daw Mya Mya", email: "parent2@demo.zeeqwat.test" },
  students: [
    {
      id: 33,
      full_name: "Htet Arkar",
      name_my: "",
      admission_no: "DPS-0003",
      is_active: true,
      relation: "mother",
      pays_fees: true,
      teachers_may_contact: true,
    },
  ],
};
const kyaw: Guardian = {
  id: 6,
  full_name: "U Kyaw Soe",
  name_my: "",
  phone: "09987654321",
  email: "",
  user: null,
  students: [
    {
      id: 43,
      full_name: "Min Khant",
      name_my: "",
      admission_no: "DPS-0013",
      is_active: true,
      relation: "father",
      pays_fees: true,
      teachers_may_contact: true,
    },
    {
      id: 44,
      full_name: "Shwe Yi",
      name_my: "",
      admission_no: "DPS-0014",
      is_active: false,
      relation: "father",
      pays_fees: true,
      teachers_may_contact: false,
    },
  ],
};
const unlinked: Guardian = { ...kyaw, students: [] };

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

type Write = (url: string, method: string) => Promise<Response> | undefined;

/**
 * GETs answer from `guardians` (or `list`, to answer the list with a status of
 * its own); writes go to `write` (default: 204 for a delete, else 200 `{}`).
 */
function stubApi(
  guardians: Guardian[] = [mya, kyaw],
  options: { list?: (url: string) => Promise<Response> | undefined; write?: Write } = {},
) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      return options.write?.(url, method) ?? json(method === "DELETE" ? 204 : 200, method === "DELETE" ? null : {});
    }
    const path = url.split("?")[0];
    if (path === "/api/admin/guardians/") {
      return options.list?.(url) ?? json(200, { count: guardians.length, next: null, previous: null, results: guardians });
    }
    const detail = /^\/api\/admin\/guardians\/(\d+)\/$/.exec(path);
    if (detail) {
      const guardian = guardians.find((g) => g.id === Number(detail[1]));
      return guardian ? json(200, guardian) : json(404, { detail: "Not found." });
    }
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function listUrls(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => (init?.method ?? "GET") === "GET" && url.split("?")[0] === "/api/admin/guardians/")
    .map(([url]) => url);
}

function writes(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== "GET")
    .map(([url, init]) => ({ url, method: init!.method }));
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  setTestUrl(PATH);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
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
          <GuardiansPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function button(name: string, scope: ParentNode = document): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

/** The topmost open dialog. */
function dialog(): HTMLElement {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  if (all.length === 0) throw new Error("No dialog");
  return all[all.length - 1];
}

function rows(): HTMLTableRowElement[] {
  return Array.from(host.querySelectorAll<HTMLTableRowElement>("tbody tr"));
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

describe("Guardian list", () => {
  it("lists guardians with phone, children and login", async () => {
    stubApi();
    await renderPage();

    expect(host.querySelector("h1")?.textContent).toBe("Guardians");
    const [first, second] = rows();
    const firstCells = Array.from(first.querySelectorAll("td"), (td) => td.textContent);
    expect(firstCells[0]).toContain("Daw Mya Mya");
    expect(firstCells[1]).toContain("09123456789");
    expect(first.querySelector('a[href="tel:09123456789"]')).not.toBeNull();
    expect(firstCells[2]).toContain("Htet Arkar");
    expect(firstCells[3]).toContain("parent2@demo.zeeqwat.test");
    const secondCells = Array.from(second.querySelectorAll("td"), (td) => td.textContent);
    expect(secondCells[2]).toContain("Min Khant, Shwe Yi");
    expect(secondCells[3]).toContain("No login");
  });

  it("keeps search and page in the URL", async () => {
    setTestUrl(PATH, "?search=mya&page=2");
    const fetchMock = stubApi();
    await renderPage();

    expect(listUrls(fetchMock)).toEqual(["/api/admin/guardians/?search=mya&page=2"]);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      setValue.call(input, "kyaw");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => vi.advanceTimersByTime(400));
    await flush();

    const params = new URLSearchParams(window.location.search);
    expect(params.get("search")).toBe("kyaw");
    expect(params.has("page")).toBe(false);
    expect(listUrls(fetchMock).at(-1)).toBe("/api/admin/guardians/?search=kyaw");
  });

  it("goes back to page 1 when the page is past the end", async () => {
    setTestUrl(PATH, "?page=9");
    const fetchMock = stubApi([mya, kyaw], {
      list: (url) => (url.includes("page=9") ? json(404, { detail: "Invalid page." }) : undefined),
    });
    await renderPage();

    expect(listUrls(fetchMock)).toEqual(["/api/admin/guardians/?page=9", "/api/admin/guardians/"]);
    expect(window.location.search).toBe("");
    expect(rows()).toHaveLength(2);
  });

  it("shows the empty states", async () => {
    stubApi([]);
    await renderPage();
    expect(host.textContent).toContain("No guardians yet");
    expect(host.textContent).toContain("Open a student and add their parent or guardian.");

    act(() => root.unmount());
    root = createRoot(host);
    setTestUrl(PATH, "?search=nobody");
    await renderPage();
    expect(host.textContent).toContain("No guardian matches your search.");
    expect(host.textContent).not.toContain("No guardians yet");
  });

  it("shows a no-access state for a 403", async () => {
    stubApi([], { list: () => json(403, { detail: "You do not have permission to perform this action." }) });
    await renderPage();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain("You don't have access to guardians");
    expect(host.querySelector("table")).toBeNull();
  });

  it("offers a retry when the list can't be loaded", async () => {
    const fetchMock = stubApi([], { list: () => json(500, "Server Error") });
    await renderPage();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain("We couldn't load the guardians");
    await click(button("Try again"));
    expect(listUrls(fetchMock)).toHaveLength(2);
  });

  it("uses Burmese names in Burmese", async () => {
    stubApi();
    await renderPage("my");
    expect(rows()[0].textContent).toContain("ဒေါ်မြမြ");
  });
});

describe("Guardian dialog", () => {
  it("opens a guardian with their students and actions", async () => {
    const fetchMock = stubApi();
    await renderPage();

    await click(rows()[0]);

    expect(fetchMock.mock.calls.map(([url]) => url)).toContain("/api/admin/guardians/5/");
    const box = dialog();
    expect(box.textContent).toContain("Daw Mya Mya");
    expect(box.textContent).toContain("Linked students");
    const student = Array.from(box.querySelectorAll("li")).find((li) => li.textContent?.includes("Htet Arkar"))!;
    expect(student.textContent).toContain("DPS-0003");
    expect(student.textContent).toContain("Mother");
    expect(student.textContent).toContain("Pays the fees");
    expect(student.textContent).toContain("Teachers may contact");
    expect(box.querySelector('a[href="tel:09123456789"]')).not.toBeNull();
    expect(box.textContent).toContain("parent2@demo.zeeqwat.test");
    button("Edit", box);
    button("Unlink login", box);
    button("Delete", box);
  });

  it("shows an inactive student and a hidden-from-teachers link", async () => {
    stubApi();
    await renderPage();

    await click(rows()[1]);
    const student = Array.from(dialog().querySelectorAll("li")).find((li) => li.textContent?.includes("Shwe Yi"))!;
    expect(student.textContent).toContain("Hidden from teachers");
    expect(student.textContent).toContain("Inactive");
    button("Link login", dialog());
  });

  it("keeps Delete disabled while students are linked", async () => {
    stubApi();
    await renderPage();

    await click(rows()[0]);
    const remove = button("Delete", dialog());
    expect(remove.disabled).toBe(true);
    const hint = document.getElementById(remove.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Unlink every student first");
  });

  it("opens Edit with the guardian's details", async () => {
    stubApi();
    await renderPage();

    await click(rows()[0]);
    await click(button("Edit", dialog()));
    expect(dialog().textContent).toContain("Edit Daw Mya Mya");
  });

  it("deletes a guardian with no students", async () => {
    const fetchMock = stubApi([mya, unlinked]);
    await renderPage();
    const before = listUrls(fetchMock).length;

    await click(rows()[1]);
    const remove = button("Delete", dialog());
    expect(remove.disabled).toBe(false);
    await click(remove);
    expect(dialog().textContent).toContain("Delete U Kyaw Soe?");
    await click(button("Delete", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/guardians/6/", method: "DELETE" }]);
    expect(listUrls(fetchMock).length).toBeGreaterThan(before);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector("h1"));
  });

  it("shows why a delete was refused", async () => {
    const fetchMock = stubApi([mya, unlinked], {
      write: () =>
        json(400, {
          detail: "Can't delete this guardian. It is still used by: guardian link (1)",
          used_by: { guardianlink: 1 },
        }),
    });
    await renderPage();

    await click(rows()[1]);
    await click(button("Delete", dialog()));
    await click(button("Delete", dialog()));

    expect(writes(fetchMock)).toEqual([{ url: "/api/admin/guardians/6/", method: "DELETE" }]);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(
      "Can't delete this. It is still used by: guardian links (1)",
    );
  });
});
