// messages/en.json and messages/my.json must stay in step: same keys, same
// placeholders, no empty Burmese strings, and Myanmar Unicode only (no Zawgyi).
// See docs/i18n.md.

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

type Messages = { [key: string]: string | Messages };

/** {"a": {"b": "x"}} -> {"a.b": "x"} */
function flat(messages: Messages, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      out[path] = value;
    } else {
      Object.assign(out, flat(value, path));
    }
  }
  return out;
}

/** The ICU argument names in a message: "Hi, {name}" -> ["name"]. */
function placeholders(message: string): string[] {
  return Array.from(message.matchAll(/\{\s*([A-Za-z0-9_]+)/g), (m) => m[1]).sort();
}

const flatEn = flat(en);
const flatMy = flat(my);

// Myanmar Unicode storage order inside one syllable (Unicode Technical Note #11):
// medials ya, ra, wa, ha; then e-vowel; upper vowels; lower vowels; aa; anusvara;
// dot below; asat; visarga.
const MARK_ORDER: Record<number, number> = {
  0x103b: 1,
  0x103c: 2,
  0x103d: 3,
  0x103e: 4,
  0x1031: 5,
  0x102d: 6,
  0x102e: 6,
  0x1032: 6,
  0x102f: 7,
  0x1030: 7,
  0x102b: 8,
  0x102c: 8,
  0x1036: 9,
  0x1037: 10,
  0x103a: 11,
  0x1038: 12,
};
const VIRAMA = 0x1039; // stacks the next consonant (also ends a kinzi)

function isConsonant(cp: number): boolean {
  return cp >= 0x1000 && cp <= 0x1021;
}

/** Problems that mean a string is Zawgyi (or broken Unicode), not Myanmar Unicode. */
function zawgyiProblems(text: string): string[] {
  const problems: string[] = [];
  const cps = Array.from(text, (c) => c.codePointAt(0)!);
  let lastRank = 0; // 0 = no base yet in this syllable (marks not allowed)
  let haveBase = false;
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    const hex = `U+${cp.toString(16).toUpperCase()}`;
    if (cp >= 0x1050 && cp <= 0x109f) {
      // Zawgyi puts its glyph variants here; Burmese text never needs them.
      problems.push(`${hex} at ${i} is outside Burmese Unicode (Zawgyi glyph range)`);
      continue;
    }
    if (cp === VIRAMA) {
      if (!haveBase || !isConsonant(cps[i + 1] ?? 0)) {
        problems.push(`${hex} at ${i} is not between two consonants`);
      }
      haveBase = false;
      lastRank = 0;
      continue;
    }
    const rank = MARK_ORDER[cp];
    if (rank !== undefined) {
      if (!haveBase) {
        // e.g. ေ (U+1031) typed before its consonant, the classic Zawgyi order.
        problems.push(`${hex} at ${i} comes before its consonant`);
      } else if (rank < lastRank) {
        problems.push(`${hex} at ${i} is out of Unicode storage order`);
      }
      lastRank = Math.max(lastRank, rank);
      continue;
    }
    // Any other character (consonant, independent vowel, digit, punctuation,
    // Latin, space) starts a new syllable; only Myanmar letters can carry marks.
    haveBase = (cp >= 0x1000 && cp <= 0x102a) || cp === 0x103f;
    lastRank = 0;
  }
  return problems;
}

describe("messages/my.json", () => {
  it("has exactly the same keys as en.json", () => {
    expect(Object.keys(flatMy).sort()).toEqual(Object.keys(flatEn).sort());
  });

  it("keeps every placeholder of the English string", () => {
    for (const [key, english] of Object.entries(flatEn)) {
      expect(placeholders(flatMy[key] ?? ""), key).toEqual(placeholders(english));
    }
  });

  it("has no empty strings", () => {
    for (const [key, burmese] of Object.entries(flatMy)) {
      expect(burmese.trim(), key).not.toBe("");
    }
  });

  it("is Myanmar Unicode, never Zawgyi", () => {
    for (const [key, burmese] of Object.entries(flatMy)) {
      expect(zawgyiProblems(burmese), `${key}: ${burmese}`).toEqual([]);
    }
  });
});

describe("zawgyiProblems", () => {
  it("accepts correctly ordered Unicode", () => {
    expect(zawgyiProblems("မင်္ဂလာပါ")).toEqual([]);
    expect(zawgyiProblems("ကျောင်းသား")).toEqual([]);
    expect(zawgyiProblems("သန္တာ ဝင်း")).toEqual([]);
    expect(zawgyiProblems("ZeeQwat လိုဂို")).toEqual([]);
  });

  it("rejects Zawgyi-style text", () => {
    // ေ typed before the consonant: Zawgyi's visual order for "ကျောင်း".
    expect(zawgyiProblems("\u1031\u1000\u103b\u102c\u1004\u103a\u1038")).not.toEqual([]);
    // Zawgyi glyph-variant code point (U+106A).
    expect(zawgyiProblems("\u106a")).not.toEqual([]);
    // Medial ra typed before its consonant.
    expect(zawgyiProblems("\u103c\u1000")).not.toEqual([]);
  });
});
