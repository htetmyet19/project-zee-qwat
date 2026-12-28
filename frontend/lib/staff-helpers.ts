// Pure helpers for Admin's Faculty Management page (/admin/faculty): the
// display rule, badges, the day sheet's staged marks, months, the page's URL
// filters and the API's messages in the UI language. The Staff tab (Task 6)
// and the Attendance tab (Task 7) both use them; neither re-implements one.

import type { StatusTone } from "@/components/StatusBadge";
import { readPage } from "@/hooks/use-url-filters";
import { localName } from "@/lib/academic-helpers";
import { asLocale, formatDay } from "@/lib/finance-oversight";
import type { Role } from "@/types/api";
import type { DayEntry, DayRow, MarkStatus, MonthRow, StaffMember, StaffType } from "@/types/staff";

/** The roles a staff record's login may have (account-options offers only these). */
export const STAFF_LOGIN_ROLES: readonly Role[] = ["faculty", "finance", "school_admin"];

/** The four marks, in the order the Day sheet's buttons and the Month columns show them. */
export const MARK_STATUSES: readonly MarkStatus[] = ["present", "late", "absent", "leave"];

export const MARK_TONES: Record<MarkStatus, StatusTone> = {
  present: "success",
  late: "warning",
  absent: "error",
  leave: "info",
};

const MYANMAR_ZERO = 0x1040;

/** `၀၉ ၄၅၀` → `09 450`: Burmese digits (U+1040–U+1049) as Western ones, everything else kept. */
export function toWesternDigits(text: string): string {
  return text.replace(/[\u1040-\u1049]/g, (digit) => String(digit.charCodeAt(0) - MYANMAR_ZERO));
}

/** A staff member's name by the display rule (the Burmese one on the Burmese UI when it isn't blank). */
export function displayName(s: { full_name: string; name_my: string }, locale: string): string {
  return localName(s.full_name, s.name_my, locale);
}

/** A staff member's position by the display rule. */
export function displayPosition(s: { position: string; position_my: string }, locale: string): string {
  return localName(s.position, s.position_my, locale);
}

/** Badges next to a name: `status.*` or `badges.*` under `admin.staff`. */
export type StaffBadge = "left" | "inactive" | "loginInactive" | "loginRoleChanged";

/** The status badge (none for active), then the login's problems, in that order. */
export function staffBadges(s: Pick<StaffMember, "status" | "user">): StaffBadge[] {
  const badges: StaffBadge[] = [];
  if (s.status === "left" || s.status === "inactive") {
    badges.push(s.status);
  }
  if (s.user && !s.user.is_active) {
    badges.push("loginInactive");
  }
  if (s.user && !STAFF_LOGIN_ROLES.includes(s.user.role)) {
    badges.push("loginRoleChanged");
  }
  return badges;
}

/** The Day sheet's changes not saved yet, by staff id. */
export type Staged = Record<number, { status: MarkStatus | null; note: string }>;

/** A row's mark as the sheet shows it: the staged one, else the saved one. */
export function effective(row: DayRow, staged: Staged): { status: MarkStatus | null; note: string } {
  return staged[row.staff.id] ?? { status: row.status, note: row.note };
}

/**
 * The mark after tapping `tapped`: tapping the chosen one clears it. The Day
 * view clears the staged note with it (`note: ""`), because the API refuses a
 * note without a status.
 */
export function toggleStatus(current: MarkStatus | null, tapped: MarkStatus): MarkStatus | null {
  return current === tapped ? null : tapped;
}

/** "Mark the rest present": every row not marked yet becomes present, keeping its note. */
export function markRestPresent(rows: DayRow[], staged: Staged): Staged {
  const next: Staged = { ...staged };
  for (const row of rows) {
    const current = effective(row, staged);
    if (current.status === null) {
      next[row.staff.id] = { status: "present", note: current.note };
    }
  }
  return next;
}

/** The entries to PUT: rows whose staged mark or trimmed note differs from the saved one, in row order. */
export function stagedEntries(rows: DayRow[], staged: Staged): DayEntry[] {
  const entries: DayEntry[] = [];
  for (const row of rows) {
    const change = staged[row.staff.id];
    if (!change) {
      continue;
    }
    const note = change.note.trim();
    if (change.status !== row.status || note !== row.note) {
      entries.push({ staff: row.staff.id, status: change.status, note });
    }
  }
  return entries;
}

/** How many people the sheet shows with each mark, and not marked, staged changes included. */
export function dayCounts(rows: DayRow[], staged: Staged): Record<MarkStatus | "notMarked", number> {
  const counts = { present: 0, late: 0, absent: 0, leave: 0, notMarked: 0 };
  for (const row of rows) {
    const status = effective(row, staged).status;
    counts[status ?? "notMarked"] += 1;
  }
  return counts;
}

export type YearMonth = { year: number; month: number };

/** `2026-12-28` → `{ year: 2026, month: 12 }`. */
export function monthOf(day: string): YearMonth {
  return { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) };
}

/** The month `delta` months after (or, negative, before) `m`. */
export function shiftMonth(m: YearMonth, delta: number): YearMonth {
  const index = m.year * 12 + (m.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The first and last day of a month as `YYYY-MM-DD`. */
export function monthBounds(year: number, month: number): { first: string; last: string } {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { first: `${year}-${pad(month)}-01`, last: `${year}-${pad(month)}-${pad(lastDay)}` };
}

/** Whether month `a` comes after month `b`. */
export function isAfterMonth(a: YearMonth, b: YearMonth): boolean {
  return a.year > b.year || (a.year === b.year && a.month > b.month);
}

/** "November 2026" in the UI language. */
export function formatMonth(year: number, month: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

/** How many people have at least one gap in the month. */
export function peopleWithGaps(rows: MonthRow[]): number {
  return rows.filter((row) => row.gaps > 0).length;
}

/**
 * The page's URL state. Defaults (the Staff tab, the Day view, active staff)
 * stay out of the URL. Every component of the page reads the URL with this one
 * reader, so one tab's change keeps the other tab's keys.
 */
export type StaffPageFilters = {
  tab: "" | "attendance";
  view: "" | "month";
  date: string;
  year: string;
  month: string;
  search: string;
  type: "" | StaffType;
  status: "" | "left" | "inactive" | "all";
  login: "" | "linked" | "none";
  page: number;
};

const DAY_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const YEAR_PATTERN = /^[0-9]{4}$/;
const MONTH_PATTERN = /^(?:[1-9]|1[0-2])$/;

export function readStaffPageFilters(params: URLSearchParams): StaffPageFilters {
  const tab = params.get("tab") ?? "";
  const view = params.get("view") ?? "";
  const date = params.get("date") ?? "";
  const year = params.get("year") ?? "";
  const month = params.get("month") ?? "";
  const type = params.get("type") ?? "";
  const status = params.get("status") ?? "";
  const login = params.get("login") ?? "";
  return {
    tab: tab === "attendance" ? tab : "",
    view: view === "month" ? view : "",
    date: DAY_PATTERN.test(date) ? date : "",
    year: YEAR_PATTERN.test(year) ? year : "",
    month: MONTH_PATTERN.test(month) ? month : "",
    search: params.get("search") ?? "",
    type: type === "teaching" || type === "non_teaching" ? type : "",
    status: status === "left" || status === "inactive" || status === "all" ? status : "",
    login: login === "linked" || login === "none" ? login : "",
    page: readPage(params),
  };
}

/** A key under `admin.staff.messages`, or `phone` for `admin.staff.errors.phone`. */
export type StaffMessageKey =
  | "staffCodeTaken"
  | "leftBeforeJoined"
  | "joinedAfterFirstMark"
  | "leftBeforeLastMark"
  | "monthClosed"
  | "accountTaken"
  | "unlinkFirst"
  | "noAccount"
  | "futureDay"
  | "rowsRefused"
  | "alreadyClosed"
  | "closeTooEarly"
  | "nothingMarked"
  | "phone";

type StaffMessageValues = { code?: string; date?: string; year?: number; month?: number };

/** The month names the API writes (its fixed `MONTH_NAMES`, never the server's locale). */
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

// The API contract's exact messages without parameters.
const EXACT_MESSAGES: Record<string, StaffMessageKey> = {
  "The leaving date can't be before the joined date.": "leftBeforeJoined",
  "This login is already linked to another staff member.": "accountTaken",
  "Unlink the current login first.": "unlinkFirst",
  "This staff member has no linked login.": "noAccount",
  "You can't mark a day in the future.": "futureDay",
  "Nothing was saved. Fix the marked rows and try again.": "rowsRefused",
  "This month is already closed.": "alreadyClosed",
  "You can close a month on its last day or later.": "closeTooEarly",
  "Nothing is marked in this month yet.": "nothingMarked",
  "Use digits, spaces, + and - only.": "phone",
};

const STAFF_CODE_TAKEN = /^Staff code (.+) is already used\.$/;
const JOINED_AFTER_FIRST_MARK = /^The joined date can't be after this person's first attendance mark \(([0-9]{4}-[0-9]{2}-[0-9]{2})\)\.$/;
const LEFT_BEFORE_LAST_MARK = /^The leaving date can't be before this person's last attendance mark \(([0-9]{4}-[0-9]{2}-[0-9]{2})\)\.$/;
const MONTH_CLOSED = new RegExp(`^(${MONTH_NAMES.join("|")}) ([0-9]{4}) is closed\\. Its attendance can't change\\.$`);

/** Which of the contract's messages `message` is, with its parameters; null for any other text. */
export function matchStaffMessage(message: string): { key: StaffMessageKey; values: StaffMessageValues } | null {
  if (Object.hasOwn(EXACT_MESSAGES, message)) {
    return { key: EXACT_MESSAGES[message], values: {} };
  }
  let match = STAFF_CODE_TAKEN.exec(message);
  if (match) {
    return { key: "staffCodeTaken", values: { code: match[1] } };
  }
  match = JOINED_AFTER_FIRST_MARK.exec(message);
  if (match) {
    return { key: "joinedAfterFirstMark", values: { date: match[1] } };
  }
  match = LEFT_BEFORE_LAST_MARK.exec(message);
  if (match) {
    return { key: "leftBeforeLastMark", values: { date: match[1] } };
  }
  match = MONTH_CLOSED.exec(message);
  if (match) {
    const month = (MONTH_NAMES as readonly string[]).indexOf(match[1]) + 1;
    return { key: "monthClosed", values: { year: Number(match[2]), month } };
  }
  return null;
}

/** next-intl's `t` for the `admin.staff` namespace fits this. */
export type StaffTranslator = {
  (key: string, values?: Record<string, string | number>): string;
  has(key: string): boolean;
};

/**
 * A message for the screen, in the UI language: a Zod key from
 * `lib/staff-forms.ts` (`errors.<key>`), one of the API contract's messages
 * (`messages.<key>`, with its date and month formatted for the locale), or
 * anything else (DRF's own messages) as sent. The Staff and Attendance tabs
 * show every API message through this.
 */
export function staffMessageText(message: string, t: StaffTranslator, locale: string): string {
  if (t.has(`errors.${message}`)) {
    return t(`errors.${message}`);
  }
  const match = matchStaffMessage(message);
  if (!match) {
    return message;
  }
  if (match.key === "phone") {
    return t("errors.phone");
  }
  const { code, date, year, month } = match.values;
  const values: Record<string, string | number> = {};
  if (code !== undefined) values.code = code;
  if (date !== undefined) values.date = formatDay(date, asLocale(locale));
  if (year !== undefined && month !== undefined) values.month = formatMonth(year, month, locale);
  return t(`messages.${match.key}`, values);
}

/** A key under `admin.staff.rowErrors`: the Day sheet shows it on the person's row, without the name. */
export type RowErrorKey = "notEmployed" | "inactive" | "duplicate" | "noteNeedsStatus";

const ROW_ERRORS: [RegExp, RowErrorKey][] = [
  [/^.+ wasn't on staff on this day\.$/, "notEmployed"],
  [/^.+ is inactive\. Reactivate them to mark a new day\.$/, "inactive"],
  [/^.+ is in this save more than once\.$/, "duplicate"],
  [/^Choose a status for .+ before adding a note\.$/, "noteNeedsStatus"],
];

/** Which per-row refusal (`rows` of a refused day save) `message` is; null for any other text. */
export function rowErrorKey(message: string): RowErrorKey | null {
  for (const [pattern, key] of ROW_ERRORS) {
    if (pattern.test(message)) {
      return key;
    }
  }
  return null;
}
