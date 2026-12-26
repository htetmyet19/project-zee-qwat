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
});
