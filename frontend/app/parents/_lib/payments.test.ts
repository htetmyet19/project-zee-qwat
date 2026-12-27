import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getFees } from "./data";
import { getInvoiceToPay, getPayments, paymentsAreOpen, submitPayment } from "./payments";
import { clearSubmitted, setStatusForTest } from "./payments-sample";
import type { PaymentDraft } from "./types";

const user = vi.hoisted(() => ({ me: null as null | { id: number; role: string; school?: { id: number } }, asked: 0 }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "sessionid=x" }) }));
vi.mock("@/lib/server-me", () => ({
  fetchMeWithCookie: async () => {
    user.asked++;
    return user.me;
  },
}));

const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
const PARENT = { id: 1, role: "parent", school: { id: 1 } };
const OTHER_PARENT = { id: 2, role: "parent", school: { id: 1 } };
const OTHER_SCHOOL_PARENT = { id: 3, role: "parent", school: { id: 2 } };

const draft = (change: Partial<PaymentDraft> = {}): PaymentDraft => ({
  account: "a-bank",
  amount: "100000",
  date: "2026-12-29",
  reference: "TX-1",
  payer_name: "U Tun Tun",
  payer_phone: "09 123 456 789",
  payer_note: "",
  ...change,
});
/** Term 2 tuition: 500,000 MMK left. */
const send = (change?: Partial<PaymentDraft>, key: string = randomUUID(), childId = "s-1001", invoiceId = "i-3") =>
  submitPayment(childId, invoiceId, key, draft(change));

beforeEach(() => {
  clearSubmitted();
  user.me = PARENT;
  user.asked = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("submitting a payment", () => {
  it("waits for Finance: same balance, no receipt", async () => {
    const before = await getFees("s-1001");
    const result = await send({ payer_phone: "+959 123-456-789", payer_note: "From my sister" });
    expect(result).toMatchObject({ ok: true });
    expect(await getFees("s-1001")).toEqual(before);

    const [payment] = await getPayments("s-1001");
    expect(payment).toMatchObject({
      student: "s-1001",
      account: "a-bank",
      amount: 100000,
      date: "2026-12-29",
      reference: "TX-1",
      status: "pending",
      note: "",
      payer_name: "U Tun Tun",
      payer_phone: "09123456789",
      payer_note: "From my sister",
      requested: [{ invoice: "i-3", amount: 100000 }],
      receipt: null,
    });
  });

  it("makes one payment out of a double click", async () => {
    const key = randomUUID();
    const [first, second] = await Promise.all([send({}, key), send({}, key)]);
    expect(first).toEqual(second);
    expect((await getPayments("s-1001")).filter((payment) => payment.reference === "TX-1")).toHaveLength(1);
  });

  it("also answers a repeated request for the full amount", async () => {
    const key = randomUUID();
    const first = await send({ amount: "500000" }, key);
    expect(await send({ amount: "500000" }, key)).toEqual(first);
  });

  it("never passes off a different payment as the first one", async () => {
    const key = randomUUID();
    await send({}, key);
    expect(await send({ reference: "TX-2" }, key)).toEqual({ ok: false, errors: {}, form: "formUsed" });
  });

  it("refuses a request key that isn't one", async () => {
    expect(await send({}, "1")).toEqual({ ok: false, errors: {}, form: "failed" });
  });

  it("keeps payments that are waiting out of the amount still to pay", async () => {
    await send({ amount: "300000", reference: "A" });
    expect(await getInvoiceToPay("s-1001", "i-3")).toMatchObject({ waiting: 300000, available: 200000 });
    expect(await send({ amount: "200001", reference: "B" })).toEqual({
      ok: false,
      errors: { amount: { code: "amountTooMuch", max: 200000 } },
    });
    expect(await send({ amount: "200000", reference: "B" })).toMatchObject({ ok: true });
    expect(await send({ amount: "1", reference: "C" })).toEqual({ ok: false, errors: {}, form: "nothingLeft" });
  });

  it("lets only one of two payments sent at the same moment through when both don't fit", async () => {
    const results = await Promise.all([
      send({ amount: "300000", reference: "A" }),
      send({ amount: "300000", reference: "B" }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
  });

  it("checks every field again on the server, whatever the browser sent", async () => {
    const result = await send({ amount: "1.5", date: "2027-01-01", payer_phone: "123" });
    expect(result).toMatchObject({
      ok: false,
      errors: { amount: { code: "amountWhole" }, date: { code: "dateFuture" }, payer_phone: { code: "phoneInvalid" } },
    });
    const nonsense = await submitPayment("s-1001", "i-3", randomUUID(), { amount: 5 } as unknown as PaymentDraft);
    expect(nonsense).toMatchObject({ ok: false, errors: { amount: { code: "amountRequired" } } });
    expect(await submitPayment("s-1001", "i-3", randomUUID(), null as unknown as PaymentDraft)).toMatchObject({ ok: false });
  });
});

describe("reference numbers", () => {
  const USED = { ok: false, errors: { reference: { code: "referenceUsed" } } };

  it("can't be used twice for one account, in any capitals, even by another parent", async () => {
    await send({ reference: "tx-1" });
    expect(await send({ reference: "TX-1" })).toEqual(USED);
    user.me = OTHER_PARENT;
    // Exactly this and nothing more: it must not say whose payment it was.
    expect(await send({ reference: "Tx-1" })).toEqual(USED);
  });

  it("can be the same in another school", async () => {
    await send();
    user.me = OTHER_SCHOOL_PARENT;
    expect(await send()).toMatchObject({ ok: true });
    expect(await send()).toEqual(USED);
  });

  it("can't repeat a confirmed one", async () => {
    const confirmed = (await getPayments("s-1001")).find((payment) => payment.status === "posted")!;
    expect(await send({ account: confirmed.account, reference: confirmed.reference.toLowerCase() })).toEqual(USED);
  });

  it("can be the same for the other account", async () => {
    await send();
    expect(await send({ account: "a-wallet" })).toMatchObject({ ok: true });
  });

  it.each(["rejected", "reversed"] as const)("can be used again after it was %s", async (status) => {
    const first = await send();
    setStatusForTest(first.ok ? first.id : "", status);
    expect(await send()).toMatchObject({ ok: true });
  });
});

describe("sample payments in a production build", () => {
  const production = (sampleData?: string) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_PARENTS_SAMPLE_DATA", sampleData);
  };

  it.each([undefined, "", "0", "true"])("are off when the setting is %j", async (setting) => {
    production(setting);
    expect(paymentsAreOpen()).toBe(false);
    expect(await getPayments("s-1001")).toEqual([]);
    await expect(getInvoiceToPay("s-1001", "i-3")).rejects.toMatchObject(NOT_FOUND);
    // A payment sent straight to the server is refused, and nothing is kept.
    expect(await send()).toEqual({ ok: false, errors: {}, form: "failed" });
    vi.unstubAllEnvs();
    expect(await getPayments("s-1001")).toHaveLength(2);
  });

  it("are on when the setting is 1", async () => {
    production("1");
    expect(paymentsAreOpen()).toBe(true);
    expect(await getInvoiceToPay("s-1001", "i-3")).toMatchObject({ available: 500000 });
    expect(await send()).toMatchObject({ ok: true });
    expect(await getPayments("s-1001")).toHaveLength(3);
  });

  it("are on in development without any setting", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_PARENTS_SAMPLE_DATA", undefined);
    expect(paymentsAreOpen()).toBe(true);
  });
});

describe("who can see and pay what", () => {
  it("asks who is signed in only once for each payment", async () => {
    await send();
    expect(user.asked).toBe(1);
  });

  it("keeps each parent's submissions apart", async () => {
    await send();
    expect(await getPayments("s-1001")).toHaveLength(3);
    user.me = OTHER_PARENT;
    expect((await getPayments("s-1001")).map((payment) => payment.status)).toEqual(["rejected", "posted"]);
    expect(await getInvoiceToPay("s-1001", "i-3")).toMatchObject({ waiting: 0, available: 500000 });
  });

  it("lists only this child's payments", async () => {
    await send();
    expect(await getPayments("s-1002")).toEqual([]);
  });

  it.each([
    ["the blocked child", "s-1003", "i-10"],
    ["a sibling's invoice", "s-1001", "i-8"],
    ["the blocked child's invoice under a linked child", "s-1001", "i-10"],
    ["an unknown invoice", "s-1001", "i-99"],
  ])("answers %s with not found", async (_, childId, invoiceId) => {
    await expect(getInvoiceToPay(childId, invoiceId)).rejects.toMatchObject(NOT_FOUND);
    await expect(send({}, randomUUID(), childId, invoiceId)).rejects.toMatchObject(NOT_FOUND);
  });

  it.each([null, { id: 3, role: "student" }, { id: 4, role: "finance" }])("answers %j with not found", async (me) => {
    user.me = me;
    await expect(getPayments("s-1001")).rejects.toMatchObject(NOT_FOUND);
    await expect(getInvoiceToPay("s-1001", "i-3")).rejects.toMatchObject(NOT_FOUND);
    await expect(send()).rejects.toMatchObject(NOT_FOUND);
  });

  it("has nothing left to pay on a paid invoice", async () => {
    expect(await getInvoiceToPay("s-1001", "i-2")).toMatchObject({ invoice: { status: "paid" }, available: 0 });
    expect(await send({}, randomUUID(), "s-1001", "i-2")).toEqual({ ok: false, errors: {}, form: "nothingLeft" });
  });
});

describe("sample payments", () => {
  it("has one confirmed with its receipt, and one rejected with a reason", async () => {
    const payments = await getPayments("s-1001");
    expect(payments.map(({ status }) => status)).toEqual(["rejected", "posted"]);
    expect(payments[0].note).not.toBe("");
    const receipt = (await getFees("s-1001")).payments.find((item) => item.id === payments[1].receipt?.id);
    expect(receipt).toMatchObject({
      receiptNumber: payments[1].receipt?.number,
      amount: payments[1].amount,
      date: payments[1].date,
    });
  });
});
