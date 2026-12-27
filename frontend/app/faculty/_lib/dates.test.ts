import { describe, expect, it } from "vitest";

import { addDays, clockParts, dateOrNothing, weekOf, weekday } from "./dates";

describe("dates", () => {
  it("does calendar arithmetic without timezones", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("starts the week on Monday", () => {
    expect(weekday("2026-12-26")).toBe(5);
    expect(weekOf("2026-12-26")).toEqual(["2026-12-21", "2026-12-27"]);
    expect(weekOf("2026-12-21")[0]).toBe("2026-12-21");
  });

  it("ignores a date from the address that is not a real day", () => {
    expect(dateOrNothing("2026-12-30")).toBe("2026-12-30");
    for (const wrong of ["", "abc", "2026-13-01", "2026-02-31", "30-12-2026", "2026-12-30T00:00"]) {
      expect(dateOrNothing(wrong), wrong).toBe("");
    }
  });

  it("splits a clock time for 12-hour display", () => {
    expect(clockParts("09:05")).toEqual({ time: "9:05", part: "morning" });
    expect(clockParts("12:00")).toEqual({ time: "12:00", part: "afternoon" });
    expect(clockParts("16:30")).toEqual({ time: "4:30", part: "evening" });
    expect(clockParts("00:10")).toEqual({ time: "12:10", part: "morning" });
    expect(clockParts("21:00")).toEqual({ time: "9:00", part: "night" });
  });
});
