import { GraduationCap } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import { act, createRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { DataTable } from "./DataTable";
import { FormInput } from "./FormInput";
import { Modal } from "./Modal";
import { Pagination } from "./Pagination";
import { SearchBar } from "./SearchBar";
import { StatCard } from "./StatCard";
import { StatusBadge } from "./StatusBadge";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(node: ReactNode, locale: "en" | "my" = "en") {
  act(() => {
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : my} timeZone="Asia/Yangon">
        {node}
      </NextIntlClientProvider>,
    );
  });
}

describe("StatusBadge", () => {
  it("always has a text label, in the UI language", () => {
    render(<StatusBadge status="pending" />);
    expect(host.textContent).toBe("Pending");
    render(<StatusBadge status="inactive" />, "my");
    expect(host.textContent).toBe(my.common.status.inactive);
  });

  it("uses only theme status tokens", () => {
    render(<StatusBadge status="active" />);
    expect(host.firstElementChild!.className).toContain("bg-(--success-bg)");
    render(<StatusBadge status="pending" />);
    expect(host.firstElementChild!.className).toContain("text-(--warning)");
  });
});

describe("Pagination", () => {
  it("summarises the range and disables Previous on the first page", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={20} total={45} onPageChange={onPageChange} />);
    expect(host.textContent).toContain("1–20 of 45");
    expect(host.textContent).toContain("Page 1 of 3");
    const [previous, next] = host.querySelectorAll("button");
    expect(previous.disabled).toBe(true);
    act(() => next.click());
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("disables Next on the last page and renders nothing for an empty list", () => {
    render(<Pagination page={3} pageSize={20} total={45} onPageChange={() => {}} />);
    expect(host.textContent).toContain("41–45 of 45");
    expect(host.querySelectorAll("button")[1].disabled).toBe(true);
    render(<Pagination page={1} pageSize={20} total={0} onPageChange={() => {}} />);
    expect(host.innerHTML).toBe("");
  });
});

describe("DataTable", () => {
  const columns = [{ key: "name", header: "Name", cell: (row: { id: number; name: string }) => row.name }];

  it("shows the empty slot, then rows that open on click or Enter", () => {
    const onRowClick = vi.fn();
    render(<DataTable columns={columns} rows={[]} isLoading={false} empty={<p>Nothing here</p>} />);
    expect(host.textContent).toContain("Nothing here");

    render(
      <DataTable
        columns={columns}
        rows={[{ id: 7, name: "Aye" }]}
        isLoading={false}
        empty={null}
        onRowClick={onRowClick}
      />,
    );
    const row = host.querySelector("tbody tr") as HTMLTableRowElement;
    expect(row.tabIndex).toBe(0);
    act(() => row.click());
    act(() => {
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onRowClick).toHaveBeenCalledTimes(2);
    expect(onRowClick).toHaveBeenCalledWith({ id: 7, name: "Aye" });
  });

  it("keeps a clickable row out of the tab order when a link in it already opens the row", () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={[{ key: "name", header: "Name", cell: (row: { id: number; name: string }) => <a href="/u/7">{row.name}</a> }]}
        rows={[{ id: 7, name: "Aye" }]}
        isLoading={false}
        empty={null}
        onRowClick={onRowClick}
        rowFocusable={false}
      />,
    );
    const row = host.querySelector("tbody tr") as HTMLTableRowElement;
    expect(row.hasAttribute("tabindex")).toBe(false);
    act(() => row.click());
    expect(onRowClick).toHaveBeenCalledExactlyOnceWith({ id: 7, name: "Aye" });
  });

  it("announces loading instead of rows", () => {
    render(<DataTable columns={columns} rows={[{ id: 1, name: "Aye" }]} isLoading empty={null} />);
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Loading…");
    expect(host.textContent).not.toContain("Aye");
  });
});

describe("Modal", () => {
  async function settle() {
    // Radix returns focus in a timeout after the dialog unmounts.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("returns focus to `returnFocusTo` when it closes, e.g. a button that replaced the trigger", async () => {
    const target = createRef<HTMLButtonElement>();
    const page = (open: boolean) => (
      <>
        <button ref={target}>Activate</button>
        {open && (
          <Modal open onOpenChange={() => {}} title="Deactivate Aye?">
            <p>Body</p>
          </Modal>
        )}
      </>
    );
    render(page(true));
    await settle();
    expect(document.activeElement).not.toBe(target.current);
    render(page(false));
    await settle();
    // Without returnFocusTo, focus goes back to whatever had it before (here: the page).
    expect(document.activeElement).not.toBe(target.current);

    const withTarget = (open: boolean) => (
      <>
        <button ref={target}>Activate</button>
        {open && (
          <Modal open onOpenChange={() => {}} title="Deactivate Aye?" returnFocusTo={target}>
            <p>Body</p>
          </Modal>
        )}
      </>
    );
    render(withTarget(true));
    await settle();
    render(withTarget(false));
    await settle();
    expect(document.activeElement).toBe(target.current);
  });
});

describe("FormInput", () => {
  it("labels the field and links its error for screen readers", () => {
    render(<FormInput id="phone" label="Phone" optional error="Too long" />);
    const input = host.querySelector("input")!;
    expect(host.querySelector('label[for="phone"]')!.textContent).toBe("Phone(optional)");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)!.textContent).toBe("Too long");
  });
});

describe("SearchBar", () => {
  it("reports the text once typing pauses for 300 ms", () => {
    vi.useFakeTimers();
    try {
      const onChange = vi.fn();
      render(<SearchBar value="" onChange={onChange} label="Search users" />);
      const input = host.querySelector("input")!;
      // React tracks the value itself, so set it through the native setter.
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      act(() => {
        setValue.call(input, "ay");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      act(() => vi.advanceTimersByTime(299));
      expect(onChange).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(onChange).toHaveBeenCalledExactlyOnceWith("ay");
      expect(input.getAttribute("aria-label")).toBe("Search users");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports once on Enter, without a second report when the pause timer would have fired", () => {
    vi.useFakeTimers();
    try {
      const onChange = vi.fn();
      render(<SearchBar value="" onChange={onChange} label="Search users" />);
      const input = host.querySelector("input")!;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      act(() => {
        setValue.call(input, "aye");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      act(() => {
        host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      expect(onChange).toHaveBeenCalledExactlyOnceWith("aye");
      act(() => vi.advanceTimersByTime(1000));
      expect(onChange).toHaveBeenCalledExactlyOnceWith("aye");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports at once when the box loses focus, e.g. the user clicks a link while typing", () => {
    vi.useFakeTimers();
    try {
      const onChange = vi.fn();
      render(<SearchBar value="" onChange={onChange} label="Search users" />);
      const input = host.querySelector("input")!;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      act(() => input.focus());
      act(() => {
        setValue.call(input, "aye");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      act(() => vi.advanceTimersByTime(100));
      // A mousedown on a link blurs the box before the click navigates.
      act(() => input.blur());
      expect(onChange).toHaveBeenCalledExactlyOnceWith("aye");
      act(() => vi.advanceTimersByTime(1000));
      expect(onChange).toHaveBeenCalledExactlyOnceWith("aye");

      // Nothing new typed: leaving the box again reports nothing.
      act(() => input.focus());
      act(() => input.blur());
      expect(onChange).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("StatCard", () => {
  it("pairs the label with the formatted value, in the UI language", () => {
    render(<StatCard label="Total students" value={1234} icon={GraduationCap} />);
    const term = host.querySelector("dt")!;
    expect(term.textContent).toBe("Total students");
    expect(term.nextElementSibling!.tagName).toBe("DD");
    expect(term.nextElementSibling!.textContent).toBe("1,234");
    expect(host.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");

    render(<StatCard label="Total students" value={12} icon={GraduationCap} />, "my");
    expect(host.querySelector("dd")!.textContent).toBe(new Intl.NumberFormat("my").format(12));
  });

  it("shows a skeleton and announces loading while the value is unknown", () => {
    render(<StatCard label="Total students" value={undefined} icon={GraduationCap} />);
    expect(host.querySelector("dt")!.textContent).toBe("Total students");
    expect(host.querySelector("dd")!.textContent).toBe("Loading…");
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("shows a preformatted value and a note below the pair", () => {
    render(<StatCard label="Finance approvals waiting" value="50+" note="2 need you" icon={GraduationCap} />);
    const term = host.querySelector("dt")!;
    expect(term.nextElementSibling!.tagName).toBe("DD");
    expect(term.nextElementSibling!.textContent).toBe("50+");
    expect(host.textContent).toContain("2 need you");
    expect(host.querySelector("dl")!.textContent).not.toContain("2 need you");
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("uses only theme tokens", () => {
    render(<StatCard label="Total staff" value={0} icon={GraduationCap} />);
    expect(host.querySelector("dd")!.textContent).toBe("0");
    expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(host.firstElementChild!.className).toContain("rounded-(--card-radius)");
  });
});
