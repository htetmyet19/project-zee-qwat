import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import ActivatePage from "./page";

let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/activate",
  useSearchParams: () => new URLSearchParams(search),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  search = "uid=Nw&token=abc-123";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function renderPage(locale: "en" | "my" = "en") {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
        <ActivatePage />
      </NextIntlClientProvider>,
    );
  });
  await flush();
}

/** The CSRF cookie request answers 200; the activate POST answers `status` with `body`. */
function mockApi(status: number, body: unknown) {
  const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (path) =>
    path === "/api/auth/csrf/"
      ? new Response(JSON.stringify({ detail: "CSRF cookie set." }), { status: 200 })
      : new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;

function type(input: HTMLInputElement, value: string) {
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit(password: string, confirm = password) {
  const [first, second] = Array.from(host.querySelectorAll<HTMLInputElement>('input[type="password"]'));
  type(first, password);
  type(second, confirm);
  await act(async () => {
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await flush();
}

function activateCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([path]) => path === "/api/auth/activate/");
}

describe("Activate page", () => {
  it("sets the password with the link's uid and token, then says the account is ready", async () => {
    const fetchMock = mockApi(200, { detail: "Account activated." });
    await renderPage();

    expect(host.querySelector("h1")!.textContent).toBe("Set up your account");
    expect(host.textContent).toContain("English");
    await submit("Brand-new-pass-77");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/csrf/");
    const [[, init]] = activateCalls(fetchMock);
    expect(init!.method).toBe("POST");
    expect(JSON.parse(init!.body as string)).toEqual({ uid: "Nw", token: "abc-123", password: "Brand-new-pass-77" });
    expect(host.querySelector("h1")!.textContent).toBe("Your account is ready");
    expect(host.querySelector('a[href="/login"]')).not.toBeNull();
    expect(host.querySelector("form")).toBeNull();
  });

  it("checks the password locally before calling the API", async () => {
    const fetchMock = mockApi(200, {});
    await renderPage();

    await submit("short");
    expect(host.textContent).toContain("Use at least 8 characters.");
    await submit("Brand-new-pass-77", "Brand-new-pass-78");
    expect(host.textContent).toContain("The passwords don't match.");
    expect(activateCalls(fetchMock)).toHaveLength(0);
  });

  /** The password field's error text, as screen readers hear it. */
  function passwordError(): string {
    const input = host.querySelector<HTMLInputElement>('input[type="password"]')!;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    return input
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)!.textContent)
      .join(" ");
  }

  it("translates the server's password rules from their codes", async () => {
    mockApi(400, {
      password: ["This password is too common.", "This password is entirely numeric."],
      password_codes: ["password_too_common", "password_entirely_numeric"],
    });
    await renderPage();
    await submit("12345678");

    expect(passwordError()).toContain(
      `${en.activate.errors.password_too_common} ${en.activate.errors.password_entirely_numeric}`,
    );
    expect(host.querySelector("form")).not.toBeNull();
  });

  it("shows the password rules in Burmese, never Django's English", async () => {
    mockApi(400, {
      password: [
        "This password is too short. It must contain at least 8 characters.",
        "This password is too similar to the email address.",
      ],
      password_codes: ["password_too_short", "password_too_similar"],
    });
    await renderPage("my");
    await submit("12345678");

    const text = passwordError();
    expect(text).toContain(`${my.activate.errors.password_too_short} ${my.activate.errors.password_too_similar}`);
    expect(text).toContain("၈");
    expect(text).not.toMatch(/[A-Za-z]/);
  });

  it("falls back to the server's English message for a code it doesn't know", async () => {
    mockApi(400, {
      password: ["This password is too common.", "This password needs a symbol."],
      password_codes: ["password_too_common", "password_no_symbol"],
    });
    await renderPage();
    await submit("12345678");

    expect(passwordError()).toContain(`${en.activate.errors.password_too_common} This password needs a symbol.`);
  });

  it("shows the server's password messages under the field when it sends no codes", async () => {
    mockApi(400, { password: ["This password is too common.", "This password is entirely numeric."] });
    await renderPage();
    await submit("12345678");

    const input = host.querySelector<HTMLInputElement>('input[type="password"]')!;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby")!.split(" ");
    const messages = describedBy.map((id) => document.getElementById(id)!.textContent).join(" ");
    expect(messages).toContain("This password is too common. This password is entirely numeric.");
    expect(host.querySelector("form")).not.toBeNull();
  });

  it.each([
    ["a used or expired link", { detail: "This link is invalid or has expired." }],
    ["a malformed link (DRF field error)", { uid: ["Ensure this field has no more than 64 characters."] }],
  ])("shows the invalid-link message for %s", async (_name, body) => {
    mockApi(400, body);
    await renderPage();
    await submit("Brand-new-pass-77");

    expect(host.querySelector('[role="alert"]')!.textContent).toBe(
      "This link is invalid or has expired. Ask your school admin for a new one.",
    );
    expect(host.querySelector("form")).toBeNull();
    expect(host.querySelector('a[href="/login"]')).not.toBeNull();
  });

  it("keeps the form and offers another try when the server fails", async () => {
    mockApi(500, "Server Error");
    await renderPage();
    await submit("Brand-new-pass-77");

    expect(host.querySelector('[role="alert"]')!.textContent).toBe("We couldn't set up your account. Please try again.");
    expect(host.querySelector("form")).not.toBeNull();
  });

  it("disables the button while the request is pending", async () => {
    let finish: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        path === "/api/auth/csrf/"
          ? Promise.resolve(new Response("{}", { status: 200 }))
          : new Promise<Response>((resolve) => (finish = resolve)),
      ),
    );
    await renderPage();
    await submit("Brand-new-pass-77");

    const button = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Setting password…");
    await act(async () => finish(new Response(JSON.stringify({ detail: "Account activated." }), { status: 200 })));
    await flush();
    expect(host.querySelector("h1")!.textContent).toBe("Your account is ready");
  });

  it.each(["", "uid=Nw", "token=abc-123", "uid=&token=abc"])(
    "shows the invalid-link state without calling the API when the URL is %j",
    async (query) => {
      search = query;
      const fetchMock = mockApi(200, {});
      await renderPage();

      expect(host.querySelector('[role="alert"]')!.textContent).toContain("This link is invalid or has expired.");
      expect(host.querySelector("form")).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("works in Burmese", async () => {
    mockApi(200, {});
    await renderPage("my");
    expect(host.querySelector("h1")!.textContent).toBe(my.activate.title);
    expect(host.querySelector('button[type="submit"]')!.textContent).toBe(my.activate.submit);
  });
});
