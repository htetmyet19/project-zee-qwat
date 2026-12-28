// The Guardians section of the student dialog, driven with a real QueryClient
// and a mocked fetch: what each guardian's card shows, in both languages, the
// fee-payer warning, the load error, and unlinking a guardian.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { Student } from "@/types/api";
import type { GuardianLink } from "@/types/guardians";

import { GuardiansSection } from "./GuardiansSection";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/students",
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const student: Student = {
  id: 31,
  admission_no: "DPS-0001",
  full_name: "Aung Myat",
  name_my: "အောင်မြတ်",
  date_of_birth: "2010-04-02",
  gender: "male",
  admission_date: null,
  is_active: true,
  user: null,
  enrollment: null,
};

const tun: GuardianLink = {
  id: 61,
  student: 31,
  guardian: 1,
  relation: "father",
  pays_fees: true,
  teachers_may_contact: true,
  guardian_detail: {
    id: 1,
    full_name: "U Tun Tun",
    name_my: "ဦးထွန်းထွန်း",
    phone: "09000000001",
    email: "tuntun@example.com",
    user: { id: 7, full_name: "U Tun Tun", email: "parent1@demo.zeeqwat.test" },
  },
  student_name: "Aung Myat",
  student_name_my: "အောင်မြတ်",
  student_admission_no: "DPS-0001",
  other_students: [{ id: 32, full_name: "Su Myat Noe", name_my: "စုမြတ်နိုး" }],
};

const khin: GuardianLink = {
  ...tun,
  id: 62,
  guardian: 2,
  relation: "mother",
  pays_fees: false,
  teachers_may_contact: false,
  guardian_detail: { id: 2, full_name: "Daw Khin Myat", name_my: "", phone: "09000000002", email: "", user: null },
  other_students: [],
};

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

/** GET guardian-links answers `links()` (or `status` when not 200); writes answer 204. */
function stubApi(links: () => GuardianLink[], status: () => number = () => 200) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") return json(204, null);
    const path = url.split("?")[0];
    if (path === "/api/admin/guardian-links/") {
      return status() === 200 ? json(200, page(links())) : json(status(), "<html>Server error</html>");
    }
    return json(404, { detail: "Not found." });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function linkGets(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => (init?.method ?? "GET") === "GET" && url.startsWith("/api/admin/guardian-links/"))
    .map(([url]) => url);
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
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

async function render(locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <GuardiansSection student={student} />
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

function dialog(): HTMLElement {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  if (all.length === 0) throw new Error("No dialog");
  return all[all.length - 1];
}

function cards(): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>("ul > li"));
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.click();
  });
  await flush();
}

describe("GuardiansSection", () => {
  it("shows each guardian with relation, phone, badges, login and siblings", async () => {
    const fetchMock = stubApi(() => [tun, khin]);
    await render();

    expect(linkGets(fetchMock)).toEqual(["/api/admin/guardian-links/?student=31"]);
    expect(host.querySelector("h3")?.textContent).toBe("Guardians");
    const [first, second] = cards();
    expect(first.textContent).toContain("U Tun Tun");
    expect(first.textContent).toContain("Father");
    expect(first.querySelector('a[href="tel:09000000001"]')).not.toBeNull();
    expect(first.textContent).toContain("tuntun@example.com");
    expect(first.textContent).toContain("Pays the fees");
    expect(first.textContent).toContain("Teachers may contact");
    expect(first.textContent).toContain("parent1@demo.zeeqwat.test");
    expect(first.textContent).toContain("Also guardian of: Su Myat Noe");
    expect(first.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Actions for U Tun Tun");

    expect(second.textContent).toContain("Daw Khin Myat");
    expect(second.textContent).toContain("Mother");
    expect(second.querySelector('a[href="tel:09000000002"]')).not.toBeNull();
    expect(second.textContent).toContain("Hidden from teachers");
    expect(second.textContent).toContain("No login");
    expect(second.textContent).not.toContain("Pays the fees");
    expect(second.textContent).not.toContain("Also guardian of");
    expect(host.textContent).not.toContain("No fee payer");
  });

  it("uses Burmese names in Burmese", async () => {
    stubApi(() => [tun, khin]);
    await render("my");

    const [first, second] = cards();
    expect(first.textContent).toContain("ဦးထွန်းထွန်း");
    expect(first.textContent).toContain("စုမြတ်နိုး ၏ အုပ်ထိန်းသူလည်း ဖြစ်ပါသည်");
    expect(first.textContent).toContain(my.admin.guardians.relation.father);
    expect(second.textContent).toContain("Daw Khin Myat");
  });

  it("joins several siblings by the language's separator", async () => {
    const twoSiblings = {
      ...tun,
      other_students: [...tun.other_students, { id: 33, full_name: "Ko Ko", name_my: "" }],
    };
    stubApi(() => [twoSiblings]);
    await render("my");
    expect(cards()[0].textContent).toContain("စုမြတ်နိုး၊ Ko Ko ၏");
  });

  it("warns when no guardian pays the fees", async () => {
    let links = [{ ...tun, pays_fees: false }, khin];
    stubApi(() => links);
    await render();
    expect(host.textContent).toContain("No fee payer");

    act(() => root.unmount());
    root = createRoot(host);
    links = [];
    await render();
    expect(host.textContent).not.toContain("No fee payer");
    expect(host.textContent).toContain(
      "No guardians yet. Add the parent or guardian who looks after this student.",
    );
    expect(buttons("Add guardian", host)).toHaveLength(1);
  });

  it("offers a retry when the guardians can't be loaded", async () => {
    let status = 500;
    const fetchMock = stubApi(
      () => [tun],
      () => status,
    );
    await render();

    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("We couldn't load the guardians.");
    status = 200;
    await click(button("Try again", host));

    expect(linkGets(fetchMock)).toHaveLength(2);
    expect(cards()[0].textContent).toContain("U Tun Tun");
  });

  it("waits for the links before offering Add guardian", async () => {
    // Loading: the answer is held back.
    let release: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (release = resolve))),
    );
    await render();
    expect(button("Add guardian", host).disabled).toBe(true);
    await act(async () => {
      release(new Response(JSON.stringify(page([tun])), { status: 200 }));
    });
    await flush();
    expect(button("Add guardian", host).disabled).toBe(false);

    // A load error: still unknown, so still disabled until a retry succeeds.
    act(() => root.unmount());
    root = createRoot(host);
    let status = 500;
    stubApi(
      () => [tun],
      () => status,
    );
    await render();
    expect(button("Add guardian", host).disabled).toBe(true);
    status = 200;
    await click(button("Try again", host));
    expect(button("Add guardian", host).disabled).toBe(false);
  });

  it("unlinking the fee payer warns and sends a delete", async () => {
    const fetchMock = stubApi(() => [tun, khin]);
    await render();

    await click(button("Unlink", cards()[0]));
    expect(dialog().textContent).toContain("Unlink U Tun Tun from Aung Myat?");
    expect(dialog().textContent).toContain("Aung Myat will have no fee payer.");
    await click(button("Unlink", dialog()));

    const deletes = fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => url);
    expect(deletes).toEqual(["/api/admin/guardian-links/61/"]);
    expect(linkGets(fetchMock)).toHaveLength(2);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await click(button("Unlink", cards()[1]));
    expect(dialog().textContent).toContain("Unlink Daw Khin Myat from Aung Myat?");
    expect(dialog().textContent).not.toContain("will have no fee payer");
  });

  it("shows Link login or Unlink login by the guardian's login", async () => {
    stubApi(() => [tun, khin]);
    await render();

    const [first, second] = cards();
    expect(buttons("Unlink login", first)).toHaveLength(1);
    expect(buttons("Link login", first)).toHaveLength(0);
    expect(buttons("Link login", second)).toHaveLength(1);
    expect(buttons("Unlink login", second)).toHaveLength(0);
    for (const card of [first, second]) {
      expect(buttons("Edit link", card)).toHaveLength(1);
      expect(buttons("Edit details", card)).toHaveLength(1);
    }
  });

  it("opens each card action's dialog", async () => {
    stubApi(() => [tun, khin]);
    await render();

    await click(button("Edit link", cards()[1]));
    expect(dialog().textContent).toContain("Edit link: Daw Khin Myat");
    await click(button("Cancel", dialog()));

    await click(button("Edit details", cards()[0]));
    expect(dialog().textContent).toContain("Edit U Tun Tun");
    await click(button("Cancel", dialog()));

    await click(button("Unlink login", cards()[0]));
    expect(dialog().textContent).toContain("Unlink parent1@demo.zeeqwat.test?");
    await click(button("Cancel", dialog()));

    await click(button("Add guardian", host));
    expect(dialog().textContent).toContain("Add a guardian for Aung Myat");
  });
});
