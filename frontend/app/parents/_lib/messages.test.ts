import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

type Tree = { [key: string]: string | Tree };

/** Every text under "parents", as ["fees.title", "Fees"]. */
function texts(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value] as [string, string]] : texts(value, `${prefix}${key}.`),
  );
}

const english = texts(en.parents);
const burmese = new Map(texts(my.parents));

describe("the Burmese text of the Parents portal", () => {
  it("uses ၊ instead of a Latin comma, and the digits 0-9", () => {
    expect([...burmese].filter(([, text]) => /[,၀-၉]/.test(text))).toEqual([]);
  });

  it("doesn't put ၊ right after a number or a date", () => {
    expect([...burmese].filter(([, text]) => /(\d|\{(date|grade|amount|max)\})၊/.test(text))).toEqual([]);
  });

  // The words agreed in docs/i18n.md and by the team.
  it.each([
    [/\bfees?\b/i, "ကျောင်းစရိတ်"],
    [/\binvoices?\b/i, "ငွေတောင်းခံလွှာ"],
    [/\breceipts?\b/i, "ပြေစာ"],
    [/\bstudents?\b/i, "ကျောင်းသား/သူ"],
  ])("says %s as %s", (word, agreed) => {
    const found = english.filter(([, text]) => word.test(text));
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter(([key]) => !burmese.get(key)?.includes(agreed)).map(([key]) => key)).toEqual([]);
  });

  it("calls a receipt only ပြေစာ", () => {
    expect([...burmese.values()].filter((text) => text.includes("ငွေလက်ခံပြေစာ"))).toEqual([]);
  });
});

describe("files with the family's data", () => {
  it.each(["data.ts", "payments.ts", "payments-sample.ts", "sample-data.ts", "signed-in-parent.ts"])(
    "%s can't be sent to the browser",
    (name) => {
      expect(readFileSync(path.join(import.meta.dirname, name), "utf8")).toMatch(/^import "server-only";$/m);
    },
  );
});
