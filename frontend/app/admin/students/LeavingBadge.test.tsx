// The leaving badge: `end_date` is the last day at school, so the student
// "Leaves" up to and including that day, and has "Left" only after it.

import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";

import { LeavingBadge } from "./LeavingBadge";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 2, 12, 0)); // 2 Nov 2026, noon local time
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function badge(endDate: string): string {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Yangon">
        <LeavingBadge endDate={endDate} />
      </NextIntlClientProvider>,
    );
  });
  return host.textContent ?? "";
}

describe("LeavingBadge", () => {
  it("says Leaves on the leaving day itself, while the student is still on roll", () => {
    expect(badge("2026-11-02")).toBe("Leaves Nov 2, 2026");
  });

  it("says Leaves for a later date and Left once the day has passed", () => {
    expect(badge("2026-11-03")).toBe("Leaves Nov 3, 2026");
    expect(badge("2026-11-01")).toBe("Left Nov 1, 2026");
  });
});
