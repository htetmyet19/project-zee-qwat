// The add/edit guardian link dialog, driven with a real QueryClient and a
// mocked fetch: finding and choosing an existing guardian, adding a new one
// (normalized phone, duplicate-phone hint), the payer and contact flags, edit
// mode, and how every kind of error shows (in the UI language, never dropped).

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { Guardian, GuardianLink } from "@/types/guardians";

import { GuardianLinkModal } from "./GuardianLinkModal";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/students",
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const student = { id: 31, full_name: "Aung Myat", name_my: "အောင်မြတ်" };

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
    email: "",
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

function child(id: number, full_name: string) {
  return {
    id,
    full_name,
    name_my: "",
    admission_no: `DPS-${id}`,
    is_active: true,
    relation: "mother" as const,
    pays_fees: false,
    teachers_may_contact: false,
  };
}

const myaMya: Guardian = {
  id: 5,
  full_name: "Daw Mya Mya",
  name_my: "",
  phone: "09123456789",
  email: "",
  user: null,
  students: [child(40, "Htet Arkar")],
};
// Already linked to this student (31).
const tunRow: Guardian = {
  id: 1,
  full_name: "U Tun Tun",
  name_my: "ဦးထွန်းထွန်း",
  phone: "09000000001",
  email: "",
  user: null,
  students: [child(31, "Aung Myat"), child(32, "Su Myat Noe")],
};
// Starts with 09123456789 but is a different number.
const prefixOnly: Guardian = { ...myaMya, id: 6, full_name: "U Prefix", phone: "091234567890", students: [] };

function page<T>(results: T[], count = results.length) {
  return { count, next: null, previous: null, results };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(body === null ? null : typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
}

type Write = (url: string, method: string, body: unknown) => Promise<Response> | undefined;

/** GET guardians/?search= answers `search(text)`; writes go to `write` (default: 201 with the body). */
function stubApi(search: (text: string) => Guardian[] | ReturnType<typeof page<Guardian>> = () => [], write?: Write) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      return write?.(url, method, body) ?? json(201, body);
    }
    const [path, qs] = url.split("?");
    if (path === "/api/admin/guardians/") {
      const answer = search(new URLSearchParams(qs).get("search") ?? "");
      return json(200, Array.isArray(answer) ? page(answer) : answer);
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

function gets(fetchMock: ReturnType<typeof stubApi>): string[] {
  return fetchMock.mock.calls.filter(([, init]) => (init?.method ?? "GET") === "GET").map(([url]) => url);
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  // Real time still passes (so `flush` works); the SearchBar's pause is skipped with advanceTimersByTime.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  document.cookie = "csrftoken=test-token";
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

const onOpenChange = vi.fn();

async function render(
  props: { links?: GuardianLink[]; link?: GuardianLink } = {},
  locale: "en" | "my" = "en",
) {
  onOpenChange.mockReset();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          <GuardianLinkModal
            open
            onOpenChange={onOpenChange}
            student={student}
            links={props.links ?? []}
            link={props.link}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

function dialog(): HTMLElement {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  if (all.length === 0) throw new Error("No dialog");
  return all[all.length - 1];
}

function buttons(name: string, scope: ParentNode = dialog()): HTMLButtonElement[] {
  return Array.from(scope.querySelectorAll("button")).filter((b) => b.textContent?.trim() === name);
}

function button(name: string, scope: ParentNode = dialog()): HTMLButtonElement {
  const found = buttons(name, scope);
  if (found.length === 0) throw new Error(`No button "${name}"`);
  return found[0];
}

/** The button whose text contains `text` (a search result). */
function result(text: string): HTMLButtonElement {
  const found = Array.from(dialog().querySelectorAll("button")).find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`No result "${text}"`);
  return found;
}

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

function alertText(): string | null | undefined {
  return dialog().querySelector('[role="alert"]')?.textContent;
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

/** Types into the guardian search and waits out the SearchBar's pause. */
async function search(text: string, label = "Search guardians") {
  const box = dialog().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!box) throw new Error("No search box");
  type(box, text);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
  await flush();
}

/** Switches to "Add a new guardian" and fills the name, phone and relation (labels in `locale`). */
async function fillNewGuardian(phone: string, locale: "en" | "my" = "en") {
  const g = (locale === "en" ? en : my).admin.guardians;
  await click(button(g.linkModal.addNew));
  type(field(g.fields.full_name), "U Kyaw Soe");
  type(field(g.fields.phone), phone);
  type(field(g.fields.relation), "father");
  await flush();
}

describe("GuardianLinkModal: find an existing guardian", () => {
  it("opens on search and shows each result's phone and children", async () => {
    const fetchMock = stubApi((text) => (text === "Mya" ? [myaMya, tunRow] : []));
    await render();

    expect(dialog().textContent).toContain("Add a guardian for Aung Myat");
    expect(button("Find an existing guardian").getAttribute("aria-pressed")).toBe("true");
    expect(button("Add a new guardian").getAttribute("aria-pressed")).toBe("false");
    expect(button("Find an existing guardian").closest('[role="group"]')?.getAttribute("aria-label")).toBe(
      "How to add the guardian",
    );
    expect(gets(fetchMock)).toEqual([]);

    await search("Mya");
    expect(gets(fetchMock)).toEqual(["/api/admin/guardians/?search=Mya"]);
    const mya = result("Daw Mya Mya");
    expect(mya.textContent).toContain("09123456789");
    expect(mya.textContent).toContain("Children: Htet Arkar");
    expect(mya.disabled).toBe(false);
    const linked = result("U Tun Tun");
    expect(linked.textContent).toContain("Already linked");
    expect(linked.disabled).toBe(true);
  });

  it("applies the search on Enter without submitting the link form", async () => {
    const fetchMock = stubApi((text) => (text === "Mya" ? [myaMya] : []));
    await render();

    // SearchBar is a form of its own; it must not sit inside the link form.
    expect(dialog().querySelector("form form")).toBeNull();
    const box = dialog().querySelector<HTMLInputElement>('input[aria-label="Search guardians"]')!;
    type(box, "Mya");
    await act(async () => {
      box.form!.requestSubmit();
    });
    await flush();

    expect(gets(fetchMock)).toEqual(["/api/admin/guardians/?search=Mya"]);
    expect(result("Daw Mya Mya")).toBeTruthy();
    expect(dialog().textContent).not.toContain("Choose an existing guardian or enter a new one.");
    expect(errorFor(field("Relation"))).toBeNull();
    expect(writes(fetchMock)).toEqual([]);
  });

  it("says when no guardian matches", async () => {
    stubApi(() => []);
    await render();
    await search("Nobody");
    expect(dialog().textContent).toContain("No guardian matches. Add a new guardian instead.");
  });

  it("links an existing guardian", async () => {
    const fetchMock = stubApi(() => [myaMya]);
    await render();

    await search("Mya");
    await click(result("Daw Mya Mya"));
    expect(dialog().textContent).toContain("Chosen: Daw Mya Mya");
    expect((field("Pays the fees") as HTMLInputElement).checked).toBe(true);
    expect((field("Teachers may contact") as HTMLInputElement).checked).toBe(false);
    type(field("Relation"), "mother");
    await click(button("Add guardian"));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/guardian-links/",
        method: "POST",
        body: { student: 31, guardian: 5, relation: "mother", pays_fees: true, teachers_may_contact: false },
      },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("lets the admin choose another guardian", async () => {
    stubApi(() => [myaMya]);
    await render();
    await search("Mya");
    await click(result("Daw Mya Mya"));
    await click(button("Choose another"));
    expect(dialog().textContent).not.toContain("Chosen: Daw Mya Mya");
    expect(dialog().querySelector('input[aria-label="Search guardians"]')).not.toBeNull();
  });

  it("asks to keep typing when there are more results than shown", async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => ({ ...myaMya, id: 100 + i, full_name: `Daw Mya ${i}` }));
    stubApi(() => page(twenty, 45));
    await render();
    await search("Daw");
    expect(dialog().textContent).toContain("Daw Mya 19");
    expect(dialog().textContent).toContain(en.admin.guardians.linkModal.searchHint);
  });

  it("requires a guardian to be chosen", async () => {
    const fetchMock = stubApi();
    await render();
    type(field("Relation"), "mother");
    await click(button("Add guardian"));

    expect(dialog().textContent).toContain("Choose an existing guardian or enter a new one.");
    expect(writes(fetchMock)).toEqual([]);
  });
});

describe("GuardianLinkModal: fee payer and contact", () => {
  it("does not pre-tick the payer when someone pays, and names who is replaced", async () => {
    stubApi();
    await render({ links: [tun] });

    const payer = field("Pays the fees") as HTMLInputElement;
    expect(payer.checked).toBe(false);
    expect(dialog().textContent).not.toContain("Replaces");
    await click(payer);
    expect(dialog().textContent).toContain("Replaces U Tun Tun as the fee payer.");
  });

  it("names who is replaced by the display rule", async () => {
    stubApi();
    await render({ links: [tun] }, "my");
    await click(field(my.admin.guardians.fields.pays_fees));
    expect(dialog().textContent).toContain("ဦးထွန်းထွန်း");
  });

  it("edit mode shows the payer hint only for another guardian", async () => {
    const fetchMock = stubApi();
    await render({ links: [tun, khin], link: khin });

    expect(dialog().textContent).toContain("Edit link: Daw Khin Myat");
    expect(buttons("Add a new guardian")).toHaveLength(0);
    expect((field("Relation") as HTMLSelectElement).value).toBe("mother");
    await click(field("Pays the fees"));
    expect(dialog().textContent).toContain("Replaces U Tun Tun as the fee payer.");
    await click(button("Save"));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/guardian-links/62/",
        method: "PATCH",
        body: { relation: "mother", pays_fees: true, teachers_may_contact: false },
      },
    ]);

    act(() => root.unmount());
    root = createRoot(host);
    await render({ links: [tun, khin], link: tun });
    expect((field("Pays the fees") as HTMLInputElement).checked).toBe(true);
    expect(dialog().textContent).not.toContain("Replaces");
  });

  it("shows the contact hint", async () => {
    stubApi();
    await render();
    const contact = field("Teachers may contact");
    const hintIds = contact.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(hintIds.map((id) => document.getElementById(id)?.textContent)).toContain(
      "The student's teachers will see this guardian's name, phone and email.",
    );
  });
});

describe("GuardianLinkModal: add a new guardian", () => {
  it("adds a new guardian with a normalized phone", async () => {
    const fetchMock = stubApi();
    await render();

    await fillNewGuardian("+95 9 123-456-789");
    expect(button("Add a new guardian").getAttribute("aria-pressed")).toBe("true");
    expect(dialog().textContent).toContain("Such as 09 123 456 789");
    await click(button("Add guardian"));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/guardian-links/",
        method: "POST",
        body: {
          student: 31,
          relation: "father",
          pays_fees: true,
          teachers_may_contact: false,
          new_guardian: { full_name: "U Kyaw Soe", name_my: "", phone: "09123456789", email: "" },
        },
      },
    ]);
  });

  it("hints at a guardian already recorded with this phone", async () => {
    let answer: Guardian[] = [myaMya, prefixOnly];
    const fetchMock = stubApi((text) => (text === "09123456789" ? answer : []));
    await render();

    await click(button("Add a new guardian"));
    type(field("Phone"), "0912345");
    await flush();
    expect(gets(fetchMock)).toEqual([]);
    type(field("Phone"), "09 123 456 789");
    await flush();
    expect(gets(fetchMock)).toEqual(["/api/admin/guardians/?search=09123456789"]);
    expect(dialog().textContent).toContain(
      "Already recorded: Daw Mya Mya (Htet Arkar). Link this guardian instead?",
    );
    expect(dialog().textContent).not.toContain("U Prefix");
    await click(button("Link Daw Mya Mya"));
    expect(button("Find an existing guardian").getAttribute("aria-pressed")).toBe("true");
    expect(dialog().textContent).toContain("Chosen: Daw Mya Mya");

    // A phone shared by a household: the only match is already linked to this student.
    act(() => root.unmount());
    root = createRoot(host);
    answer = [{ ...tunRow, phone: "09123456789" }, prefixOnly];
    await render();
    await click(button("Add a new guardian"));
    type(field("Phone"), "09123456789");
    await flush();
    expect(dialog().textContent).toContain(
      "Already recorded: U Tun Tun (Aung Myat, Su Myat Noe). Link this guardian instead?",
    );
    expect(dialog().textContent).toContain("Already linked");
    expect(buttons("Link U Tun Tun")).toHaveLength(0);
  });

  it("gives no hint when only a longer number starts with the phone", async () => {
    stubApi(() => [prefixOnly]);
    await render();
    await click(button("Add a new guardian"));
    type(field("Phone"), "09123456789");
    await flush();
    expect(dialog().textContent).not.toContain("Already recorded");
  });
});

describe("GuardianLinkModal: errors", () => {
  it("puts the server's phone error on the phone field", async () => {
    const fetchMock = stubApi(undefined, () =>
      json(400, { new_guardian: { phone: ["Enter a Myanmar mobile number, such as 09 123 456 789."] } }),
    );
    await render();
    await fillNewGuardian("09123456789");
    await click(button("Add guardian"));

    expect(writes(fetchMock)).toHaveLength(1);
    expect(errorFor(field("Phone"))).toBe("Enter a Myanmar mobile number, such as 09 123 456 789.");
    expect(alertText()).toBeUndefined();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("shows the server's phone message in Burmese", async () => {
    stubApi(undefined, () =>
      json(400, { new_guardian: { phone: ["Enter a Myanmar mobile number, such as 09 123 456 789."] } }),
    );
    await render({}, "my");
    await fillNewGuardian("09123456789", "my");
    await click(button(my.admin.guardians.section.add));

    expect(errorFor(field(my.admin.guardians.fields.phone))).toBe(my.admin.guardians.errors.phoneInvalid);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("shows a form's own errors by their keys in the UI language", async () => {
    const fetchMock = stubApi();
    await render({}, "my");
    await click(button(my.admin.guardians.linkModal.addNew));
    await click(button(my.admin.guardians.section.add));

    expect(errorFor(field(my.admin.guardians.fields.full_name))).toBe(my.admin.guardians.errors.required);
    expect(errorFor(field(my.admin.guardians.fields.phone))).toBe(my.admin.guardians.errors.required);
    expect(errorFor(field(my.admin.guardians.fields.relation))).toBe(my.admin.guardians.errors.relationRequired);
    expect(writes(fetchMock)).toEqual([]);
  });

  it("shows the payer race in the current language", async () => {
    stubApi(undefined, () =>
      json(400, { detail: "Another guardian was just made the fee payer. Reload and try again." }),
    );
    await render({}, "my");
    await fillNewGuardian("09123456789", "my");
    await click(button(my.admin.guardians.section.add));

    expect(alertText()).toBe(my.admin.guardians.messages.payerRace);
  });

  it("shows a message it doesn't know as sent", async () => {
    stubApi(undefined, () => json(400, { detail: "Something new went wrong." }));
    await render({}, "my");
    await fillNewGuardian("09123456789", "my");
    await click(button(my.admin.guardians.section.add));

    expect(alertText()).toBe("Something new went wrong.");
  });

  it("puts a guardian error from the server under the search", async () => {
    stubApi(
      () => [myaMya],
      () => json(400, { guardian: ["This guardian is already linked to this student."] }),
    );
    await render();
    await search("Mya");
    await click(result("Daw Mya Mya"));
    type(field("Relation"), "mother");
    await click(button("Add guardian"));

    expect(dialog().textContent).toContain("This guardian is already linked to this student.");
    expect(alertText()).toBeUndefined();
  });

  it("falls back to a generic message when the save fails without a usable answer", async () => {
    let attempt = 0;
    stubApi(undefined, () => {
      attempt += 1;
      return attempt === 1 ? Promise.reject(new TypeError("Failed to fetch")) : json(500, "<html>Server Error</html>");
    });
    await render();
    await fillNewGuardian("09123456789");

    await click(button("Add guardian"));
    expect(alertText()).toBe("We couldn't save this. Check your connection and try again.");
    await click(button("Add guardian"));
    expect(attempt).toBe(2);
    expect(alertText()).toBe("We couldn't save this. Check your connection and try again.");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("sends one request when Add guardian is pressed twice", async () => {
    const fetchMock = stubApi(undefined, () => new Promise<Response>(() => {}));
    await render();
    await fillNewGuardian("09123456789");

    const add = button("Add guardian");
    await act(async () => {
      add.click();
      add.click();
    });
    await flush();

    expect(writes(fetchMock)).toHaveLength(1);
    const pending = button("Adding…");
    expect(pending.disabled).toBe(true);
  });
});
