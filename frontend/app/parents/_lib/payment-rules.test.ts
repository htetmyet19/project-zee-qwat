import { describe, expect, it } from "vitest";

import { checkPayment, normalizePhone, sameReference } from "./payment-rules";
import type { MoneyAccount, PaymentDraft } from "./types";

const ACCOUNTS: MoneyAccount[] = [
  { id: "cash", kind: "cash", name_en: "Office", name_my: "ရုံး", account_name: "", number: "" },
  { id: "bank", kind: "bank", name_en: "Bank", name_my: "ဘဏ်", account_name: "School", number: "0000" },
];
const LIMITS = { accounts: ACCOUNTS, available: 500000, today: "2026-12-30" };
const DRAFT: PaymentDraft = {
  account: "bank",
  amount: "200000",
  date: "2026-12-29",
  reference: "TX-1",
  payer_name: "U Tun Tun",
  payer_phone: "09123456789",
  payer_note: "",
};

const errors = (change: Partial<PaymentDraft>, limits = LIMITS) => checkPayment({ ...DRAFT, ...change }, limits).errors;
const code = (field: keyof PaymentDraft, value: string) => errors({ [field]: value })[field]?.code;

describe("checkPayment", () => {
  it("accepts a complete payment and cleans what was typed", () => {
    const { errors, values } = checkPayment(
      { ...DRAFT, amount: " 200,000 ", reference: " TX-1 ", payer_name: " U Tun Tun ", payer_phone: "+959 123-456-789" },
      LIMITS,
    );
    expect(errors).toEqual({});
    expect(values).toEqual({ ...DRAFT, amount: 200000 });
  });

  it("needs a bank or wallet account the school has; cash is paid at the office", () => {
    expect(code("account", "")).toBe("account");
    expect(code("account", "nope")).toBe("account");
    expect(code("account", "cash")).toBe("account");
  });

  it.each([
    ["", "amountRequired"],
    ["0", "amountWhole"],
    ["-5", "amountWhole"],
    ["10.5", "amountWhole"],
    ["1e3", "amountWhole"],
    ["12,34", "amountWhole"],
    ["abc", "amountWhole"],
    ["500001", "amountTooMuch"],
    ["99999999999999999999", "amountTooMuch"],
    ["1", undefined],
    ["500000", undefined],
    ["၂၀၀၀၀၀", undefined],
  ])("checks the amount %j", (amount, expected) => {
    expect(code("amount", amount)).toBe(expected);
  });

  it("says how much can still be paid", () => {
    expect(errors({ amount: "500001" }).amount).toEqual({ code: "amountTooMuch", max: 500000 });
  });

  it.each([
    ["", "dateRequired"],
    ["2026-02-30", "dateInvalid"],
    ["30/12/2026", "dateInvalid"],
    ["0026-12-30", "dateInvalid"],
    ["2026-12-31", "dateFuture"],
    ["2026-10-01", undefined], // 90 days ago
    ["2026-09-30", "dateOld"],
    ["2026-12-30", undefined],
  ])("checks the date %j against the demo's today", (date, expected) => {
    expect(code("date", date)).toBe(expected);
  });

  it("limits the reference, the name and the note", () => {
    expect(code("reference", "  ")).toBe("referenceRequired");
    expect(code("reference", "x".repeat(80))).toBeUndefined();
    expect(code("reference", "x".repeat(81))).toBe("referenceLong");
    expect(code("payer_name", " ")).toBe("nameRequired");
    expect(code("payer_name", "x".repeat(121))).toBe("nameLong");
    expect(code("payer_note", "")).toBeUndefined();
    expect(code("payer_note", "x".repeat(250))).toBeUndefined();
    expect(code("payer_note", "x".repeat(251))).toBe("noteLong");
  });

  it("reports every wrong field at once", () => {
    const empty = { account: "", amount: "", date: "", reference: "", payer_name: "", payer_phone: "", payer_note: "" };
    expect(Object.keys(errors(empty))).toEqual(["account", "amount", "date", "reference", "payer_name", "payer_phone"]);
  });
});

describe("normalizePhone", () => {
  it.each([
    ["091234567", "091234567"],
    ["0912345678", "0912345678"],
    ["09123456789", "09123456789"],
    ["09 123 456 789", "09123456789"],
    ["09-123-456-789", "09123456789"],
    ["+959123456789", "09123456789"],
    ["+95 9 123 456 789", "09123456789"],
    ["၀၉၁၂၃၄၅၆၇၈၉", "09123456789"],
  ])("saves %j as %s", (typed, saved) => {
    expect(normalizePhone(typed)).toBe(saved);
  });

  it.each(["09123456", "091234567890", "0112345678", "+66912345678", "+9509123456789", "09abc4567", "9123456789"])(
    "refuses %j",
    (typed) => {
      expect(normalizePhone(typed)).toBeNull();
      expect(code("payer_phone", typed)).toBe("phoneInvalid");
    },
  );
});

describe("sameReference", () => {
  it("ignores capital letters and spaces around it", () => {
    expect(sameReference("TX-1", " tx-1 ")).toBe(true);
    expect(sameReference("TX-1", "TX-2")).toBe(false);
  });
});
