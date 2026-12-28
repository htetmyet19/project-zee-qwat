import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import my from "@/messages/my.json";
import type { Role } from "@/types/api";
import type { DayRow, MarkStatus, MonthRow, StaffBrief } from "@/types/staff";

import {
  dayCounts,
  displayName,
  displayPosition,
  formatMonth,
  isAfterMonth,
  markRestPresent,
  matchStaffMessage,
  monthBounds,
  monthOf,
  peopleWithGaps,
  readStaffPageFilters,
  rowErrorKey,
  shiftMonth,
  staffBadges,
  staffMessageText,
  type StaffTranslator,
  stagedEntries,
  toggleStatus,
  toWesternDigits,
} from "./staff-helpers";

const brief = (id: number, over: Partial<StaffBrief> = {}): StaffBrief => ({
  id,
  staff_code: `T-00${id}`,
  full_name: `Person ${id}`,
  name_my: "",
  position: "Teacher",
  position_my: "",
  staff_type: "teaching",
  is_active: true,
  ...over,
});
const row = (id: number, status: MarkStatus | null = null, note = ""): DayRow => ({
  staff: brief(id),
  status,
  note,
  marked_by: null,
  updated_at: null,
});

describe("display helpers", () => {
  it("reads Burmese digits and applies the display rule", () => {
    expect(toWesternDigits("၀၉ ၄၅၀-၁၂၃")).toBe("09 450-123");
    expect(displayName({ full_name: "U Aung Naing", name_my: "ဦးအောင်နိုင်" }, "my")).toBe("ဦးအောင်နိုင်");
    expect(displayName({ full_name: "U Aung Naing", name_my: " " }, "my")).toBe("U Aung Naing");
    expect(displayPosition({ position: "Driver", position_my: "ယာဉ်မောင်း" }, "en")).toBe("Driver");
  });

  it("lists a staff member's badges: status, then the login's state", () => {
    const login = (role: Role, is_active = true) => ({ id: 1, email: "a@b.co", full_name: "A", role, is_active });
    expect(staffBadges({ status: "active", user: null })).toEqual([]);
    expect(staffBadges({ status: "left", user: login("faculty", false) })).toEqual(["left", "loginInactive"]);
    expect(staffBadges({ status: "inactive", user: login("parent") })).toEqual(["inactive", "loginRoleChanged"]);
  });
});

describe("day sheet helpers", () => {
  it("toggles a mark, clearing it when the chosen one is tapped again", () => {
    expect(toggleStatus("present", "present")).toBeNull();
    expect(toggleStatus(null, "late")).toBe("late");
    expect(toggleStatus("late", "absent")).toBe("absent");
  });

  it("marks the rest present, stages only real changes and counts the sheet", () => {
    const rows = [row(1, "absent", "Sick"), row(2), row(3)];
    expect(markRestPresent(rows, { 3: { status: null, note: "x" } })).toEqual({
      2: { status: "present", note: "" },
      3: { status: "present", note: "x" },
    });
    // Unchanged rows are left out.
    expect(
      stagedEntries(rows, {
        1: { status: "absent", note: " Sick " },
        2: { status: "late", note: "" },
        3: { status: null, note: "" },
      }),
    ).toEqual([{ staff: 2, status: "late", note: "" }]);
    expect(stagedEntries(rows, { 1: { status: null, note: "" } })).toEqual([{ staff: 1, status: null, note: "" }]);
    expect(dayCounts(rows, { 2: { status: "present", note: "" } })).toEqual({
      present: 1,
      late: 0,
      absent: 1,
      leave: 0,
      notMarked: 1,
    });
  });
});

describe("month helpers", () => {
  it("works out months, their bounds and their names", () => {
    expect(monthOf("2026-12-28")).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(monthBounds(2026, 2)).toEqual({ first: "2026-02-01", last: "2026-02-28" });
    expect(monthBounds(2028, 2).last).toBe("2028-02-29");
    expect(isAfterMonth({ year: 2027, month: 1 }, { year: 2026, month: 12 })).toBe(true);
    expect(formatMonth(2026, 11, "en")).toBe("November 2026");
    expect(peopleWithGaps([{ gaps: 0 }, { gaps: 2 }, { gaps: 1 }] as MonthRow[])).toBe(2);
  });
});

describe("readStaffPageFilters", () => {
  const read = (q: string) => readStaffPageFilters(new URLSearchParams(q));

  it("keeps defaults out and drops anything invalid", () => {
    expect(read("")).toEqual({
      tab: "",
      view: "",
      date: "",
      year: "",
      month: "",
      search: "",
      type: "",
      status: "",
      login: "",
      page: 1,
    });
    expect(read("tab=attendance&view=month&year=2026&month=11")).toMatchObject({
      tab: "attendance",
      view: "month",
      year: "2026",
      month: "11",
    });
    expect(read("tab=nope&view=week&date=28-12-2026&month=13&status=active&type=x&login=y&page=3")).toEqual({
      tab: "",
      view: "",
      date: "",
      year: "",
      month: "",
      search: "",
      type: "",
      status: "",
      login: "",
      page: 3,
    });
    expect(read("status=all&type=non_teaching&login=none&search=Aung").status).toBe("all");
  });
});

describe("API messages", () => {
  it("recognises the contract's messages", () => {
    expect(matchStaffMessage("Staff code T-001 is already used.")).toEqual({
      key: "staffCodeTaken",
      values: { code: "T-001" },
    });
    expect(matchStaffMessage("The joined date can't be after this person's first attendance mark (2026-11-03).")).toEqual({
      key: "joinedAfterFirstMark",
      values: { date: "2026-11-03" },
    });
    expect(
      matchStaffMessage("The leaving date can't be before this person's last attendance mark (2026-12-21).")?.key,
    ).toBe("leftBeforeLastMark");
    expect(matchStaffMessage("November 2026 is closed. Its attendance can't change.")).toEqual({
      key: "monthClosed",
      values: { year: 2026, month: 11 },
    });
    expect(matchStaffMessage("Nothing was saved. Fix the marked rows and try again.")?.key).toBe("rowsRefused");
    expect(matchStaffMessage("Use digits, spaces, + and - only.")?.key).toBe("phone");
    expect(matchStaffMessage("This field is required.")).toBeNull();
  });

  it("recognises the per-row refusals", () => {
    expect(rowErrorKey("U Aung Naing is inactive. Reactivate them to mark a new day.")).toBe("inactive");
    expect(rowErrorKey("Daw Mya Sein wasn't on staff on this day.")).toBe("notEmployed");
    expect(rowErrorKey("Choose a status for Ko Ko before adding a note.")).toBe("noteNeedsStatus");
    expect(rowErrorKey("Ko Ko is in this save more than once.")).toBe("duplicate");
  });

  it("shows each message in the UI language, with dates and months formatted for it", () => {
    // createTranslator types its keys from the messages; the app's useTranslations("admin.staff") fits as is.
    const tEn = createTranslator({ locale: "en", messages: en, namespace: "admin.staff" }) as unknown as StaffTranslator;
    const tMy = createTranslator({ locale: "my", messages: my, namespace: "admin.staff" }) as unknown as StaffTranslator;
    expect(
      staffMessageText("The joined date can't be after this person's first attendance mark (2026-11-03).", tEn, "en"),
    ).toBe("The joined date can't be after this person's first attendance mark (Nov 3, 2026).");
    expect(staffMessageText("November 2026 is closed. Its attendance can't change.", tEn, "en")).toBe(
      "November 2026 is closed. Its attendance can't change.",
    );
    expect(staffMessageText("November 2026 is closed. Its attendance can't change.", tMy, "my")).toBe(
      `${formatMonth(2026, 11, "my")} ကို ပိတ်ပြီးဖြစ်သောကြောင့် တက်ရောက်မှုကို ပြောင်း၍ မရပါ။`,
    );
    expect(staffMessageText("Use digits, spaces, + and - only.", tMy, "my")).toBe("ဂဏန်း၊ space၊ + နှင့် - သာ ရေးပါ။");
    // A Zod key.
    expect(staffMessageText("leftBeforeJoined", tEn, "en")).toBe("The last working day can't be before the joined date.");
    // Anything else, as sent.
    expect(staffMessageText("This field is required.", tMy, "my")).toBe("This field is required.");
  });
});
