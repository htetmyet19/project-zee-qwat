import { describe, expect, it } from "vitest";

import { localDigits, toLatinDigits } from "./digits";

describe("digits", () => {
  it("reads Myanmar, Latin and mixed digits", () => {
    expect(toLatinDigits("၄၅")).toBe("45");
    expect(toLatinDigits("4၅.၅")).toBe("45.5");
    expect(toLatinDigits("abc")).toBe("abc");
  });

  it("shows digits in the chosen language", () => {
    expect(localDigits(150, "my")).toBe("၁၅၀");
    expect(localDigits("9:00", "en")).toBe("9:00");
  });
});
