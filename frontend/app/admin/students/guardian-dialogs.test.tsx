// The guardian's own dialogs, driven with a real QueryClient and a mocked
// fetch: Edit details, Link login and Unlink login.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { PersonOption } from "@/types/api";
import type { GuardianDetail } from "@/types/guardians";

import { GuardianFormModal } from "./GuardianFormModal";
import { LinkGuardianAccountModal, UnlinkGuardianAccountModal } from "./LinkGuardianAccountModal";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/students",
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const myaMya: GuardianDetail = {
  id: 5,
  full_name: "Daw Mya Mya",
  name_my: "ဒေါ်မြမြ",
  phone: "09123456789",
  email: "mya@example.com",
  user: null,
};
const parentAccounts: PersonOption[] = [
  { id: 9, full_name: "Daw Mya Mya", email: "parent9@demo.zeeqwat.test" },
  { id: 10, full_name: "U Hla", email: "parent10@demo.zeeqwat.test" },
];

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
}

type Write = (url: string, method: string, body: unknown) => Promise<Response> | undefined;

/** GET account-options answers `accounts`; writes go to `write` (default: 200 with the body). */
function stubApi(accounts: PersonOption[] = parentAccounts, write?: Write) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      return write?.(url, method, body) ?? json(200, body ?? {});
    }
    if (url === "/api/admin/guardians/account-options/") return json(200, accounts);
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
const onOpenChange = vi.fn();

beforeEach(() => {
  document.cookie = "csrftoken=test-token";
  onOpenChange.mockReset();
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

async function render(node: ReactNode, locale: "en" | "my" = "en") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
          {node}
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

function button(name: string, scope: ParentNode = dialog()): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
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

describe("GuardianFormModal", () => {
  it("GuardianFormModal saves the details with a normalized phone", async () => {
    const fetchMock = stubApi();
    await render(<GuardianFormModal open onOpenChange={onOpenChange} guardian={myaMya} />);

    expect(dialog().textContent).toContain("Edit Daw Mya Mya");
    expect((field("Name in Burmese") as HTMLInputElement).value).toBe("ဒေါ်မြမြ");
    type(field("Phone"), "09 123 456 780");
    await click(button("Save"));

    expect(writes(fetchMock)).toEqual([
      {
        url: "/api/admin/guardians/5/",
        method: "PATCH",
        body: { full_name: "Daw Mya Mya", name_my: "ဒေါ်မြမြ", phone: "09123456780", email: "mya@example.com" },
      },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("puts the server's phone error on the phone field, in Burmese", async () => {
    stubApi(undefined, () => json(400, { phone: ["Enter a Myanmar mobile number, such as 09 123 456 789."] }));
    await render(<GuardianFormModal open onOpenChange={onOpenChange} guardian={myaMya} />, "my");
    await click(button(my.admin.academics.actions.save));

    expect(errorFor(field(my.admin.guardians.fields.phone))).toBe(my.admin.guardians.errors.phoneInvalid);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("checks the phone before sending", async () => {
    const fetchMock = stubApi();
    await render(<GuardianFormModal open onOpenChange={onOpenChange} guardian={myaMya} />);
    type(field("Phone"), "01 234 567");
    await click(button("Save"));

    expect(errorFor(field("Phone"))).toBe("Enter a Myanmar mobile number, such as 09 123 456 789.");
    expect(writes(fetchMock)).toEqual([]);
  });
});

describe("LinkGuardianAccountModal", () => {
  it("LinkGuardianAccountModal lists only free parent accounts and links one", async () => {
    const fetchMock = stubApi();
    await render(<LinkGuardianAccountModal open onOpenChange={onOpenChange} guardian={myaMya} />);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/admin/guardians/account-options/"]);
    expect(dialog().textContent).toContain("Link a parent login");
    expect(dialog().textContent).toContain("Choose the parent login that belongs to Daw Mya Mya.");
    const options = Array.from((field("Parent account") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toContain("Daw Mya Mya (parent9@demo.zeeqwat.test)");
    expect(options).toContain("U Hla (parent10@demo.zeeqwat.test)");
    type(field("Parent account"), "9");
    await click(button("Link login"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/guardians/5/link-account/", method: "POST", body: { user: 9 } },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows a taken account in Burmese", async () => {
    stubApi(undefined, () => json(400, { detail: "This account is already linked to another guardian." }));
    await render(<LinkGuardianAccountModal open onOpenChange={onOpenChange} guardian={myaMya} />, "my");
    type(field(my.admin.guardians.account.account), "9");
    await click(button(my.admin.guardians.actions.linkLogin));

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(my.admin.guardians.messages.accountTaken);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("asks for an account before sending", async () => {
    const fetchMock = stubApi();
    await render(<LinkGuardianAccountModal open onOpenChange={onOpenChange} guardian={myaMya} />);
    await click(button("Link login"));

    expect(errorFor(field("Parent account"))).toBe("This field is required.");
    expect(writes(fetchMock)).toEqual([]);
  });

  it("points to Users when there are no unlinked parent accounts", async () => {
    stubApi([]);
    await render(<LinkGuardianAccountModal open onOpenChange={onOpenChange} guardian={myaMya} />);

    expect(dialog().textContent).toContain("No unlinked parent accounts. Create one in Users");
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/admin/users");
  });
});

describe("UnlinkGuardianAccountModal", () => {
  it("UnlinkGuardianAccountModal asks and unlinks", async () => {
    const fetchMock = stubApi();
    await render(
      <UnlinkGuardianAccountModal
        open
        onOpenChange={onOpenChange}
        guardianId={5}
        guardianName="U Tun Tun"
        email="parent1@demo.zeeqwat.test"
      />,
    );

    expect(dialog().textContent).toContain("Unlink parent1@demo.zeeqwat.test?");
    expect(dialog().textContent).toContain("U Tun Tun will no longer be linked to this login.");
    await click(button("Unlink login"));

    expect(writes(fetchMock)).toEqual([
      { url: "/api/admin/guardians/5/unlink-account/", method: "POST", body: undefined },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows why the unlink failed, in Burmese", async () => {
    stubApi(undefined, () => json(400, { detail: "This guardian has no linked account." }));
    await render(
      <UnlinkGuardianAccountModal
        open
        onOpenChange={onOpenChange}
        guardianId={5}
        guardianName="U Tun Tun"
        email="parent1@demo.zeeqwat.test"
      />,
      "my",
    );
    await click(button(my.admin.guardians.actions.unlinkLogin));

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(my.admin.guardians.messages.noAccount);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
