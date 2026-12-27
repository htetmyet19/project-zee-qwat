import { describe, expect, it, vi } from "vitest";

import my from "@/messages/my.json";

import { createText } from "./format";
import { translator } from "./test-intl";

const english = createText(translator("en"), "en");
const burmese = createText(translator("my"), "my");

describe("createText", () => {
  it("writes dates without the browser's month names: Chrome has none in Burmese", () => {
    const format = vi.spyOn(Intl.DateTimeFormat.prototype as { readonly format: unknown }, "format", "get");
    try {
      expect(burmese.formatDate("2026-12-30")).toBe("2026 ဒီဇင်ဘာ 30");
      expect(english.formatDate("2026-09-05")).toBe("5 Sept 2026");
      expect(format).not.toHaveBeenCalled();
    } finally {
      format.mockRestore();
    }
  });

  it("uses the same month names as the longer dates", () => {
    for (let month = 1; month <= 12; month++) {
      const date = `2026-${String(month).padStart(2, "0")}-05`;
      const standard = (region: string, name: "long" | "short") =>
        new Intl.DateTimeFormat(region, { day: "numeric", month: name, year: "numeric" }).format(new Date(2026, month - 1, 5));
      expect(burmese.formatDate(date)).toBe(standard("my-u-nu-latn", "long"));
      expect(english.formatDate(date)).toBe(standard("en-GB", "short"));
    }
  });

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
