// The shared academic components that the Academics and Students pages use:
// YearSelect, SetupEmptyState and DeleteRecordModal.

import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { AcademicYear } from "@/types/api";

import { DeleteRecordModal } from "./DeleteRecordModal";
import { SetupEmptyState } from "./SetupEmptyState";
import { YearSelect } from "./YearSelect";

const nav = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/academics",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const years: AcademicYear[] = [
  { id: 1, name: "2026–2027", name_my: "၂၀၂၆–၂၀၂၇", start_date: "2026-06-01", end_date: "2027-03-31", is_current: true },
  { id: 2, name: "2025–2026", name_my: "", start_date: "2025-06-01", end_date: "2026-03-31", is_current: false },
];

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  nav.search = "";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render(node: ReactNode, locale: "en" | "my" = "en") {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
        {node}
      </NextIntlClientProvider>,
    );
  });
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error("No dialog");
  return found;
}

function button(name: string, scope: ParentNode): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll("button")).find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

describe("YearSelect", () => {
  it("marks the current year and reports the chosen id as a number", async () => {
    const onChange = vi.fn();
    await render(<YearSelect years={years} value={1} onChange={onChange} label="Academic year" />);

    const select = host.querySelector("select")!;
    expect(Array.from(select.options, (option) => option.textContent)).toEqual(["2026–2027 (current)", "2025–2026"]);
    expect(host.querySelector("label")?.textContent).toBe("Academic year");

    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    act(() => {
      setValue.call(select, "2");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("shows the Burmese year name in Burmese", async () => {
    await render(<YearSelect years={years} value={1} onChange={() => {}} label="ပညာသင်နှစ်" />, "my");

    expect(host.querySelector("select")!.options[0].textContent).toBe("၂၀၂၆–၂၀၂၇ (လက်ရှိ)");
  });
});

describe("SetupEmptyState", () => {
  it("links to the tab for the step, keeping the selected year", async () => {
    nav.search = "tab=allocation&year=2";
    await render(<SetupEmptyState step="section" />);

    expect(host.textContent).toContain("Add sections to your grades first");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/admin/academics?tab=classes&year=2");
  });

  it("uses the given action instead of the link", async () => {
    await render(<SetupEmptyState step="grade" action={<button type="button">Add grade</button>} />);

    expect(host.querySelector("a")).toBeNull();
    expect(button("Add grade", host)).toBeTruthy();
  });
});

describe("DeleteRecordModal", () => {
  it("closes after a successful delete", async () => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn(() => Promise.resolve());
    await render(<DeleteRecordModal open onOpenChange={onOpenChange} title="Delete Grade 5?" onConfirm={onConfirm} />);

    expect(dialog().textContent).toContain("Delete Grade 5?");
    await act(async () => {
      button("Delete", dialog()).click();
    });

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("translates a refusal and stays open", async () => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn(() =>
      Promise.reject(new ApiError(400, { detail: "You can't delete the current academic year." })),
    );
    await render(
      <DeleteRecordModal open onOpenChange={onOpenChange} title="ဖျက်မည်လား။" onConfirm={onConfirm} />,
      "my",
    );

    await act(async () => {
      button("ဖျက်မည်", dialog()).click();
    });

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(my.admin.academics.messages.deleteCurrentYear);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("names an unknown model by its raw key in a blocked delete", async () => {
    const onConfirm = vi.fn(() =>
      Promise.reject(new ApiError(400, { detail: "Can't delete.", used_by: { feeschedule: 1, enrollment: 4 } })),
    );
    await render(<DeleteRecordModal open onOpenChange={() => {}} title="Delete?" onConfirm={onConfirm} />);

    await act(async () => {
      button("Delete", dialog()).click();
    });

    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(
      "Can't delete this. It is still used by: enrolments (4), feeschedule (1)",
    );
  });
});
