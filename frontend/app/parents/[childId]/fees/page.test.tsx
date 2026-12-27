import { afterEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { PaymentStatusBadge } from "../../_components/StatusBadge";
import { type Language, renderIn } from "../../_lib/test-intl";

import FeesPage from "./page";
import ReceiptPage from "./receipts/[receiptId]/page";

vi.mock("next-intl/server", async () => (await import("../../_lib/test-intl")).intlServer);
vi.mock("../../_lib/signed-in-parent", () => ({ getSignedInParent: async () => ({ id: 1, role: "parent" }) }));

const fees = (childId: string, language: Language = "en") =>
  renderIn(language, () => FeesPage({ params: Promise.resolve({ childId }), searchParams: Promise.resolve({}) }));

const receipt = (childId: string, receiptId: string, language: Language = "en") =>
  renderIn(language, () =>
    ReceiptPage({ params: Promise.resolve({ childId, receiptId }), searchParams: Promise.resolve({}) }),
  );

afterEach(() => vi.unstubAllEnvs());

const row = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll("li")].find((item) => item.textContent?.includes(text))!;

describe("fees page", () => {
  it("shows the balance, the overdue amount and who checks payments", async () => {
    const text = (await fees("s-1001")).textContent;
    expect(text).toContain("610,000 MMK");
    expect(text).toContain("500,000 MMK");
    expect(text).toContain(en.parents.fees.note);
    // Part of the balance is already overdue, so this date is only the next one.
    expect(text).toContain("Next payment due 8 Jan 2027");
  });

  it("shows everything about an invoice that is partly paid and overdue", async () => {
    const item = row(await fees("s-1001"), "Term 2 tuition");
    for (const text of ["INV-2026-0874", "1,200,000 MMK", "700,000 MMK", "500,000 MMK", "15 Dec 2026"]) {
      expect(item.textContent).toContain(text);
    }
    const badges = [...item.querySelectorAll("span.rounded-full:not([aria-hidden])")].map((badge) => badge.textContent);
    expect(badges).toEqual(["Partly paid", "Overdue"]);
  });

  it("links every payment to its own receipt", async () => {
    const host = await fees("s-1001");
    const history = [...host.querySelectorAll("section")].at(-1)!;
    const links = [...history.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["Receipt RCT-2026-0845", "/parents/s-1001/fees/receipts/p-4"],
      ["Receipt RCT-2026-0790", "/parents/s-1001/fees/receipts/p-3"],
      ["Receipt RCT-2026-0298", "/parents/s-1001/fees/receipts/p-2"],
      ["Receipt RCT-2026-0141", "/parents/s-1001/fees/receipts/p-1"],
    ]);
    const payment = row(history, "RCT-2026-0790").textContent;
    expect(payment).toContain("10 Dec 2026");
    expect(payment).toContain("Mobile wallet");
  });

  it("has a Pay button only on invoices with money remaining", async () => {
    const pay = async (childId: string) =>
      [...(await fees(childId)).querySelectorAll('a[href*="/fees/pay/"][data-slot=button]')].map((link) => [
        link.textContent,
        link.getAttribute("aria-label"),
        link.getAttribute("href"),
      ]);
    expect(await pay("s-1001")).toEqual([
      ["Pay", "Pay: Term 2 tuition", "/parents/s-1001/fees/pay/i-3"],
      ["Pay", "Pay: Examination fee", "/parents/s-1001/fees/pay/i-4"],
      ["Pay", "Pay: Science lab fee", "/parents/s-1001/fees/pay/i-5"],
    ]);
    expect(await pay("s-1002")).toEqual([]);
  });

  it("lists submitted payments: confirmed with a receipt, rejected with a reason and Submit again", async () => {
    const host = await fees("s-1001");
    const confirmed = row(host, "DEMO-WALLET-0001");
    expect(confirmed.textContent).toContain(en.parents.submitted.status.posted);
    expect(confirmed.querySelector("a")?.getAttribute("href")).toBe("/parents/s-1001/fees/receipts/p-4");

    const rejected = row(host, "DEMO-BANK-0002");
    expect(rejected.textContent).toContain(en.parents.submitted.status.rejected);
    expect(rejected.textContent).toContain("Reason: We could not find this transfer");
    expect(rejected.querySelector("a")?.textContent).toBe(en.parents.submitted.again);
    expect(rejected.querySelector("a")?.getAttribute("href")).toBe("/parents/s-1001/fees/pay/i-5?from=sp-2");

    expect((await fees("s-1002")).textContent).toContain(en.parents.submitted.empty);
  });

  it.each(["en", "my"] as const)("shows nothing about submitting in a production build (%s)", async (language) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_PARENTS_SAMPLE_DATA", undefined);
    const { fees: text, submitted } = (language === "my" ? my : en).parents;
    const host = await fees("s-1001", language);
    expect(host.querySelector('a[href*="/fees/pay/"]')).toBeNull();
    for (const hidden of [text.note, submitted.title, submitted.demo, "DEMO-BANK-0002"]) {
      expect(host.textContent).not.toContain(hidden);
    }
    // The rest of the page stays.
    expect(host.textContent).toContain(text.balance);
    expect(row(host, "RCT-2026-0845")).toBeDefined();
  });

  it("shows everything in a production build made for the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_PARENTS_SAMPLE_DATA", "1");
    const host = await fees("s-1001");
    expect(host.querySelectorAll('a[href*="/fees/pay/"][data-slot=button]')).toHaveLength(3);
    expect(host.textContent).toContain(en.parents.fees.note);
    expect(host.textContent).toContain(en.parents.submitted.title);
  });

  it("says that a submitted payment is only a demo", () => {
    expect(en.parents.submitted.sent).toMatch(/^Demo: /);
    expect(my.parents.submitted.sent).toMatch(/^နမူနာ - /);
  });

  it("shows a cancelled payment as Cancelled, not as its receipt", async () => {
    for (const [language, text] of [["en", "Cancelled"], ["my", "ပယ်ဖျက်ပြီး"]] as const) {
      const host = await renderIn(language, () => <PaymentStatusBadge status="reversed" />);
      expect(host.textContent).toBe(text);
    }
  });

  it("is translated into Burmese", async () => {
    const host = await fees("s-1001", "my");
    expect(host.querySelector("h1")?.textContent).toBe(my.parents.fees.title);
    expect(host.textContent).toContain(my.parents.fees.note);
    expect(host.textContent).toContain(my.parents.fees.status.partlyPaid);
  });
});

describe("receipt page", () => {
  it("shows the whole receipt inside the printed area", async () => {
    const area = (await receipt("s-1001", "p-3")).querySelector("[data-print-area]")!;
    for (const text of ["RCT-2026-0790", "Aung Myat", "INV-2026-0874", "10 Dec 2026", "Mobile wallet", "700,000 MMK"]) {
      expect(area.textContent).toContain(text);
    }
    expect(area.querySelector("a, button")).toBeNull();
    // So a printed demo receipt can't pass for a real one.
    expect(area.textContent).toContain(en.parents.sampleData);
  });

  it("is translated into Burmese", async () => {
    expect((await receipt("s-1001", "p-3", "my")).textContent).toContain(my.parents.receipt.title);
  });

  it("refuses another child's receipt", async () => {
    for (const [childId, receiptId] of [["s-1002", "p-3"], ["s-1001", "p-10"], ["s-1003", "p-10"]]) {
      await expect(receipt(childId, receiptId)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  });
});
