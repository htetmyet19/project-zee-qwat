import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitPayment } from "../../../../_lib/payments";
import { clearSubmitted } from "../../../../_lib/payments-sample";
import { type Language, renderIn } from "../../../../_lib/test-intl";
import en from "@/messages/en.json";
import my from "@/messages/my.json";

import PayInvoicePage from "./page";

vi.mock("next-intl/server", async () => (await import("../../../../_lib/test-intl")).intlServer);
vi.mock("../../../../_lib/signed-in-parent", () => ({ getSignedInParent: async () => ({ id: 1, role: "parent" }) }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

const pay = (childId: string, invoiceId: string, from?: string, language: Language = "en") =>
  renderIn(language, () =>
    PayInvoicePage({ params: Promise.resolve({ childId, invoiceId }), searchParams: Promise.resolve({ from }) }),
  );
const send = (amount: string, reference: string) =>
  submitPayment("s-1001", "i-3", crypto.randomUUID(), {
    account: "a-bank",
    amount,
    date: "2026-12-29",
    reference,
    payer_name: "U Tun Tun",
    payer_phone: "09123456789",
    payer_note: "",
  });

beforeEach(clearSubmitted);
afterEach(() => vi.unstubAllEnvs());

describe("pay page", () => {
  it("shows the invoice and the three methods", async () => {
    const host = await pay("s-1001", "i-3");
    expect(host.textContent).toContain("Term 2 tuition");
    expect(host.textContent).toContain("You can pay up to500,000 MMK");
    expect([...host.querySelectorAll("label")].map((label) => label.textContent)).toEqual([
      "Bank transfer",
      "Mobile wallet",
      "Cash",
    ]);
  });

  it("takes payments that are waiting off the amount that can be paid", async () => {
    await send("200000", "A");
    expect((await pay("s-1001", "i-3")).textContent).toContain("You can pay up to300,000 MMK");
    await send("300000", "B");
    const host = await pay("s-1001", "i-3");
    expect(host.textContent).toContain(en.parents.pay.allWaiting);
    expect(host.querySelector("form")).toBeNull();
  });

  it("has no form for an invoice that is already paid", async () => {
    const host = await pay("s-1001", "i-2");
    expect(host.textContent).toContain(en.parents.pay.paid);
    expect(host.querySelector("form")).toBeNull();
  });

  it("starts Submit again from the rejected payment, with the reason", async () => {
    const host = await pay("s-1001", "i-5", "sp-2");
    const value = (name: string) => host.querySelector(`[name=${name}]`)?.getAttribute("value");
    expect(host.textContent).toContain("Reason: We could not find this transfer");
    expect([value("amount"), value("date"), value("reference")]).toEqual(["60000", "2026-12-23", "DEMO-BANK-0002"]);
    expect(host.textContent).toContain(en.parents.pay.demoAccount);
    expect(host.textContent).toContain(en.parents.pay.warning);
  });

  it("starts empty from anything else", async () => {
    for (const [invoiceId, from] of [["i-3", "sp-2"], ["i-4", "sp-1"], ["i-5", "nope"]]) {
      expect((await pay("s-1001", invoiceId, from)).querySelector("[name=amount]")).toBeNull();
    }
  });

  it("never asks for a PIN, a password or a card", async () => {
    const host = await pay("s-1001", "i-5", "sp-2");
    const names = [...host.querySelectorAll("[name]")].map((field) => field.getAttribute("name"));
    expect([...new Set(names)]).toEqual([
      "account",
      "amount",
      "date",
      "reference",
      "payer_name",
      "payer_phone",
      "evidence",
      "payer_note",
    ]);
    expect(host.querySelector("[type=password]")).toBeNull();
  });

  it("is translated into Burmese", async () => {
    const text = (await pay("s-1001", "i-5", "sp-2", "my")).textContent;
    expect(text).toContain(my.parents.pay.title);
    expect(text).toContain(my.parents.pay.fields.reference);
    expect(text).toContain(my.parents.pay.demoAccount);
  });

  it("is not found in a production build, unless it was made for the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_PARENTS_SAMPLE_DATA", undefined);
    await expect(pay("s-1001", "i-3")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    vi.stubEnv("NEXT_PUBLIC_PARENTS_SAMPLE_DATA", "1");
    expect((await pay("s-1001", "i-3")).querySelector("form")).not.toBeNull();
  });

  it("refuses another child's invoice", async () => {
    for (const [childId, invoiceId] of [["s-1001", "i-8"], ["s-1001", "i-10"], ["s-1003", "i-10"]]) {
      await expect(pay(childId, invoiceId)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  });
});
