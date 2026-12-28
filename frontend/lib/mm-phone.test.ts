// The Myanmar mobile phone rule, with the same cases as the backend's
// apps/students/phone.py tests.

import { describe, expect, it } from "vitest";

import { normalizePhone } from "./mm-phone";

describe("normalizePhone", () => {
  it.each([
    ["09123456789", "09123456789"],
    ["09 123 456 789", "09123456789"],
    ["+959123456789", "09123456789"],
    ["+95 9 123-456-789", "09123456789"],
    ["၀၉၁၂၃၄၅၆၇၈၉", "09123456789"],
    ["091234567", "091234567"],
    [" 09‑1234‑5678 ", "0912345678"],
  ])("accepts %s", (typed, saved) => {
    expect(normalizePhone(typed)).toBe(saved);
  });

  it.each([
    "",
    "0912345",
    "091234567890",
    "01 234 567",
    "+9501234567",
    "09abc456789",
    "9123456789",
    // Fullwidth and Arabic-Indic digits: the same list as the backend.
    "０９１２３４５６７８９",
    "09١٢٣٤٥٦٧٨٩",
  ])("refuses %s", (typed) => {
    expect(normalizePhone(typed)).toBeNull();
  });
});
