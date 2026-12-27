// The API sends school-local dates ("2026-12-26") and times ("09:00"), so the
// browser's own timezone must never take part. UTC is used only for arithmetic.

const DAY = 86_400_000;

function utc(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

/** A date from the address, or "" when it is not a real day: anyone can edit an address. */
export function dateOrNothing(value: string): string {
  const time = /^[12]\d{3}-\d\d-\d\d$/.test(value) ? utc(value) : NaN;
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value) ? value : "";
}

export function addDays(date: string, days: number): string {
  return new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
}

/** 0 = Monday, as in Django. */
export function weekday(date: string): number {
  return (new Date(utc(date)).getUTCDay() + 6) % 7;
}

/** The Monday and Sunday around a date. */
export function weekOf(date: string): [string, string] {
  const monday = addDays(date, -weekday(date));
  return [monday, addDays(monday, 6)];
}

export type DayPart = "morning" | "afternoon" | "evening" | "night";

export function clockParts(clock: string): { time: string; part: DayPart } {
  const [hour, minute] = clock.split(":");
  const h = Number(hour);
  const part = h < 12 ? "morning" : h < 16 ? "afternoon" : h < 19 ? "evening" : "night";
  return { time: `${h % 12 || 12}:${minute}`, part };
}
