import { describe, expect, it } from "vitest";

import { initials } from "./initials";

describe("initials", () => {
  it("takes the first letters of the first and last words", () => {
    expect(initials("Aye Aye Mon")).toBe("AM");
    expect(initials("Htet Myet")).toBe("HM");
  });

  it("uses one letter for a single word", () => {
    expect(initials("Admin")).toBe("A");
  });

  it("returns ? for an empty or blank name", () => {
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
  });

  it("uppercases and ignores extra spaces", () => {
    expect(initials("  zaw   min  ")).toBe("ZM");
  });

  it("takes the first code point of Myanmar words", () => {
    expect(initials("အောင် ကျော်")).toBe("အက");
  });

  it("skips Myanmar honorifics written in Latin script", () => {
    expect(initials("Daw Thandar Win")).toBe("TW");
    expect(initials("U Ba Maung")).toBe("BM");
    expect(initials("Ko Zaw Min")).toBe("ZM");
    expect(initials("ma hnin wai")).toBe("HW");
    expect(initials("Dr. Aung Kyaw")).toBe("AK");
  });

  it("skips several honorifics in a row", () => {
    expect(initials("Sayama Daw Khin Mya")).toBe("KM");
  });

  it("skips Myanmar honorifics written in Burmese script", () => {
    expect(initials("ဒေါ် သန္တာ ဝင်း")).toBe("သဝ");
    expect(initials("ဦး ဘ မောင်")).toBe("ဘမ");
    expect(initials("ဆရာမ ခင် မြ")).toBe("ခမ");
  });

  it("keeps the original words when the name is only honorifics", () => {
    expect(initials("Saw")).toBe("S");
    expect(initials("U Ma")).toBe("UM");
  });
});
