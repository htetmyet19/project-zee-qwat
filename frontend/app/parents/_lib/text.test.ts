import { describe, expect, it } from "vitest";

import { createText } from "./format";
import en from "./text.en.json";
import my from "./text.my.review.json";

/** { a: { b: "x" } } → [["a.b", "x"]] */
function flatten(node: object, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort();

const english = flatten(en);
const burmese = flatten(my);

describe("English and Burmese text", () => {
  it("have identical keys in the same order", () => {
    expect(burmese.map(([key]) => key)).toEqual(english.map(([key]) => key));
  });

  it("use the same placeholders", () => {
    const byKey = (entries: [string, string][]) =>
      Object.fromEntries(entries.map(([key, text]) => [key, placeholders(text)]));
    expect(byKey(burmese)).toEqual(byKey(english));
  });

  it("have no empty text", () => {
    expect([...english, ...burmese].filter(([, text]) => text.trim() === "")).toEqual([]);
  });
});

// Zawgyi stores the vowel ေ before its consonant and uses code points that
// Myanmar Unicode gives to other languages.
const ZAWGYI = /[\u1060-\u109f]|(?<![\u1000-\u1021\u103b-\u103f])\u1031/;

describe("Burmese encoding", () => {
  it("recognises Zawgyi", () => {
    expect("\u1031\u1000\u103a\u102c\u1004\u1039\u1038").toMatch(ZAWGYI);
    expect("\u1000\u103b\u1031\u102c\u1004\u103a\u1038").not.toMatch(ZAWGYI);
  });

  it("is Myanmar Unicode in normal form, never Zawgyi", () => {
    expect(burmese.filter(([, text]) => ZAWGYI.test(text) || text !== text.normalize("NFC"))).toEqual([]);
  });
});

describe("createText", () => {
  it("formats in English", () => {
    const text = createText("en");
    expect(text.formatDate("2026-12-30")).toBe("30 Dec 2026");
    expect(text.formatMoney(460000)).toBe("460,000 MMK");
    expect(text.formatMonth("2026-12")).toBe("December 2026");
    expect(text.formatDay("2026-12-30")).toMatch(/^Wednesday,? 30 Dec$/);
  });

  it("formats in Burmese, with the same digits as IDs and marks", () => {
    const text = createText("my");
    expect(text.t("dashboard.title")).toBe(my.dashboard.title);
    expect(text.formatMoney(460000)).toBe(my.money.replace("{amount}", "460,000"));
    expect(text.formatDate("2026-12-30")).toMatch(/2026.*ဒီဇင်ဘာ.*30/);
    expect(text.formatMonth("2026-12")).toMatch(/2026.*ဒီဇင်ဘာ/);
    expect(text.formatDay("2026-12-30")).toMatch(/ဒီဇင်ဘာ.*30.*ဗုဒ္ဓဟူး/);
  });

  it("falls back to English for a language we don't have", () => {
    expect(createText("fr").t("dashboard.title")).toBe(en.dashboard.title);
  });
});
