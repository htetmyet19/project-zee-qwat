// The Faculty page's unsaved-changes guard: leaving with staged marks asks
// first, through confirmLeave or any in-app link click.

import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";

import { UnsavedGuardProvider, useUnsavedGuard } from "./unsaved-guard";

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: router.push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/faculty",
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ onGo }: { onGo: () => void }) {
  const { setDirty, confirmLeave } = useUnsavedGuard();
  return (
    <div>
      <button type="button" onClick={() => setDirty(true)}>
        dirty
      </button>
      <button type="button" onClick={() => setDirty(false)}>
        clean
      </button>
      <button type="button" onClick={() => confirmLeave(onGo)}>
        go
      </button>
      {/* A next/link Link, like the sidebar's. */}
      <Link href="/admin/students">Students</Link>
    </div>
  );
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  router.push.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render(onGo: () => void) {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
        <UnsavedGuardProvider>
          <Probe onGo={onGo} />
        </UnsavedGuardProvider>
      </NextIntlClientProvider>,
    );
  });
}

/** A button anywhere on the page (the dialog renders in a portal). */
function button(name: string): HTMLButtonElement {
  const found = Array.from(document.body.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

async function press(name: string) {
  await act(async () => {
    button(name).click();
  });
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

/**
 * Clicks the link and reports whether the guard prevented the default. The
 * link's own listener runs after the guard's capture listener; it records the
 * flag and then stops jsdom's navigation, which it doesn't implement.
 */
async function clickLink(name: string): Promise<boolean> {
  const link = Array.from(host.querySelectorAll("a")).find((a) => a.textContent === name)!;
  let prevented = false;
  const record = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };
  link.addEventListener("click", record);
  await act(async () => {
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
  link.removeEventListener("click", record);
  return prevented;
}

describe("unsaved-changes guard", () => {
  it("runs the action at once when nothing is staged", async () => {
    const onGo = vi.fn();
    await render(onGo);

    await press("go");

    expect(onGo).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });

  it("asks first when changes are staged and discards on confirm", async () => {
    const onGo = vi.fn();
    await render(onGo);

    await press("dirty");
    await press("go");

    expect(dialog()?.textContent).toContain("Discard unsaved changes?");
    expect(onGo).not.toHaveBeenCalled();

    await press("Discard changes");
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();

    // Discarding cleared the staged state: the next leave runs at once.
    await press("go");
    expect(onGo).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeNull();
  });

  it("keeps the changes on Keep editing", async () => {
    const onGo = vi.fn();
    await render(onGo);

    await press("dirty");
    await press("go");
    await press("Keep editing");

    expect(dialog()).toBeNull();
    expect(onGo).not.toHaveBeenCalled();

    // Still dirty: leaving asks again.
    await press("go");
    expect(dialog()?.textContent).toContain("Discard unsaved changes?");
  });

  it("catches an in-app link while dirty", async () => {
    const onGo = vi.fn();
    await render(onGo);

    expect(await clickLink("Students")).toBe(false);
    expect(dialog()).toBeNull();

    await press("dirty");
    expect(await clickLink("Students")).toBe(true);
    expect(dialog()?.textContent).toContain("Discard unsaved changes?");
    expect(router.push).not.toHaveBeenCalled();

    await press("Discard changes");
    expect(router.push).toHaveBeenCalledWith("/admin/students");
    expect(dialog()).toBeNull();

    // Clean again after discarding: links work as usual.
    expect(await clickLink("Students")).toBe(false);
    expect(onGo).not.toHaveBeenCalled();
  });

  it("stops asking once the changes are saved", async () => {
    const onGo = vi.fn();
    await render(onGo);

    await press("dirty");
    await press("clean");
    await press("go");

    expect(onGo).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });
});
