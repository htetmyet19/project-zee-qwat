import { describe, expect, it } from "vitest";

import my from "@/messages/my.json";

import { createText } from "./format";
import { translator } from "./test-intl";

const english = createText(translator("en"), "en");
const burmese = createText(translator("my"), "my");

describe("createText", () => {
  it("formats in English", () => {
    expect(english.formatDate("2026-12-30")).toBe("30 Dec 2026");
    expect(english.formatMoney(460000)).toBe("460,000 MMK");
    expect(english.formatMonth("2026-12")).toBe("December 2026");
    expect(english.formatDay("2026-12-30")).toMatch(/^Wednesday,? 30 Dec$/);
  });

  it("formats in Burmese, with the same digits as IDs and marks", () => {
    expect(burmese.formatMoney(460000)).toBe(my.parents.money.replace("{amount}", "460,000"));
    expect(burmese.formatDate("2026-12-30")).toMatch(/2026.*ဒီဇင်ဘာ.*30/);
    expect(burmese.formatMonth("2026-12")).toMatch(/2026.*ဒီဇင်ဘာ/);
    expect(burmese.formatDay("2026-12-30")).toMatch(/ဒီဇင်ဘာ.*30.*ဗုဒ္ဓဟူး/);
  });
});
