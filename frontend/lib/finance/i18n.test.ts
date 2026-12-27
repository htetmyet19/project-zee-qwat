import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

import { build, latin } from "./i18n";

const english = build("en", createTranslator({ locale: "en", messages: en, namespace: "finance" }) as never);
const burmese = build("my", createTranslator({ locale: "my", messages: my, namespace: "finance" }) as never);

describe("lib/finance/i18n", () => {
  it("writes money, dates and months in both languages", () => {
    expect(english.money("1250000")).toBe("1,250,000 Ks");
    expect(burmese.money("1250000")).toBe("၁,၂၅၀,၀၀၀ ကျပ်");
    expect(english.date("2026-12-05")).toBe("5 Dec 2026");
    expect(burmese.date("2026-12-05")).toBe("၂၀၂၆ ဒီဇင်ဘာ ၅");
    expect(english.month("2026-02-01")).toBe("Feb 2026");
    expect(burmese.month("2026-02-01", true)).toBe("ဖေဖော်ဝါရီ");
    expect(english.date(null)).toBe("");
  });

  it("reads Burmese digits", () => {
    expect(latin("၁၀,၅၀၀")).toBe("10,500");
  });

  it("shows time in Myanmar", () => {
    expect(english.time("2026-12-05T03:00:00Z")).toBe("09:30");
  });

  it("says a key, a key with values, or a message from the server", () => {
    expect(english.say("common.cash")).toBe("Cash");
    expect(burmese.say({ en: "No", my: "မရပါ" })).toBe("မရပါ");
    expect(english.say(["moneyCalendar.bills", { bills: "1" }])).toBe("Bills: 1");
  });
});
