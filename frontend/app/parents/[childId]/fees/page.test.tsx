import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "../../_lib/text.en.json";
import my from "../../_lib/text.my.review.json";

import FeesPage from "./page";
import ReceiptPage from "./receipts/[receiptId]/page";

const locale = vi.hoisted(() => ({ current: "en" }));
vi.mock("next-intl/server", () => ({ getLocale: async () => locale.current }));

function toHost(page: ReactNode) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <NextIntlClientProvider locale={locale.current} messages={{}}>
      {page}
    </NextIntlClientProvider>,
  );
  return host;
}

async function fees(childId: string, language = "en") {
  locale.current = language;
  return toHost(await FeesPage({ params: Promise.resolve({ childId }), searchParams: Promise.resolve({}) }));
}

async function receipt(childId: string, receiptId: string, language = "en") {
  locale.current = language;
  return toHost(
    await ReceiptPage({ params: Promise.resolve({ childId, receiptId }), searchParams: Promise.resolve({}) }),
  );
}

const row = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll("li")].find((item) => item.textContent?.includes(text))!;

describe("fees page", () => {
  it("shows the balance, the overdue amount and who checks payments", async () => {
    const text = (await fees("s-1001")).textContent;
    expect(text).toContain("610,000 MMK");
    expect(text).toContain("500,000 MMK");
    expect(text).toContain(en.fees.note);
    // Part of the balance is already overdue, so this date is only the next one.
    expect(text).toContain("Next payment due 8 Jan 2027");
  });

  it("shows everything about an invoice that is partly paid and overdue", async () => {
    const item = row(await fees("s-1001"), "Term 2 tuition");
    for (const text of ["INV-2026-0874", "1,200,000 MMK", "700,000 MMK", "500,000 MMK", "15 Dec 2026"]) {
      expect(item.textContent).toContain(text);
    }
    const badges = [...item.querySelectorAll("[data-slot=badge]")].map((badge) => badge.textContent);
    expect(badges).toEqual(["Partly paid", "Overdue"]);
  });

  it("links every payment to its own receipt", async () => {
    const host = await fees("s-1001");
    const links = [...host.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["Receipt RCT-2026-0845", "/parents/s-1001/fees/receipts/p-4"],
      ["Receipt RCT-2026-0790", "/parents/s-1001/fees/receipts/p-3"],
      ["Receipt RCT-2026-0298", "/parents/s-1001/fees/receipts/p-2"],
      ["Receipt RCT-2026-0141", "/parents/s-1001/fees/receipts/p-1"],
    ]);
    const payment = row(host, "RCT-2026-0790").textContent;
    expect(payment).toContain("10 Dec 2026");
    expect(payment).toContain("Mobile wallet");
  });

  it("is view-only: nothing to pay with or upload", async () => {
    const host = await fees("s-1001");
    expect(host.querySelector("form, input, button, select, textarea")).toBeNull();
  });

  it("is translated into Burmese", async () => {
    const host = await fees("s-1001", "my");
    expect(host.querySelector("h1")?.textContent).toBe(my.fees.title);
    expect(host.textContent).toContain(my.fees.note);
    expect(host.textContent).toContain(my.fees.status.partlyPaid);
  });
});

describe("receipt page", () => {
  it("shows the whole receipt inside the printed area", async () => {
    const area = (await receipt("s-1001", "p-3")).querySelector("[data-print-area]")!;
    for (const text of ["RCT-2026-0790", "Aung Myat", "INV-2026-0874", "10 Dec 2026", "Mobile wallet", "700,000 MMK"]) {
      expect(area.textContent).toContain(text);
    }
    expect(area.querySelector("a, button")).toBeNull();
  });

  it("is translated into Burmese", async () => {
    expect((await receipt("s-1001", "p-3", "my")).textContent).toContain(my.receipt.title);
  });

  it("refuses another child's receipt", async () => {
    for (const [childId, receiptId] of [["s-1002", "p-3"], ["s-1001", "p-10"], ["s-1003", "p-10"]]) {
      await expect(receipt(childId, receiptId)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  });
});
