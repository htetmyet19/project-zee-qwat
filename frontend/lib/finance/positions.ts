// What each person may do in Finance. The rights are in docs/finance.md; Django enforces them.

export type Position = "admin" | "manager" | "clerk" | "cashier";

export const EVERYONE: Position[] = ["admin", "manager", "clerk", "cashier"];
export const OFFICE: Position[] = ["admin", "manager", "clerk"];
export const DECIDERS: Position[] = ["admin", "manager"];

/** Pages that a cashier may not open, so their sidebar does not show them. */
const OFFICE_PAGES = ["concessions", "payroll", "budgets", "reports", "ledger", "settings"];

export function navFor<T extends { key: string }>(nav: T[], position: Position | null): T[] {
  return position !== null && OFFICE.includes(position) ? nav : nav.filter((item) => !OFFICE_PAGES.includes(item.key));
}
