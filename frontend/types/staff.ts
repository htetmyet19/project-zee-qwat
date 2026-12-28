// Shapes of the Faculty Management API (/api/admin/staff/ and
// /api/admin/staff-attendance/), one to one with the contract in
// docs/superpowers/plans/2026-12-28-faculty-management.md.

import type { Role } from "@/types/api";

export type StaffType = "teaching" | "non_teaching";

/** "inactive" if not active; else "left" if the last working day is before today; else "active". */
export type StaffStatus = "active" | "left" | "inactive";

export type MarkStatus = "present" | "late" | "absent" | "leave";

/** A staff record's linked login. `role` is the login's current role, any of `Role`. */
export interface StaffLogin {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
}

/** One staff record. `email`, `address`, `name_my` and `position_my` are `""` when blank, never null. */
export interface StaffMember {
  id: number;
  staff_code: string;
  full_name: string;
  name_my: string;
  position: string;
  position_my: string;
  staff_type: StaffType;
  joined_on: string;
  left_on: string | null;
  phone: string;
  email: string;
  address: string;
  is_active: boolean;
  status: StaffStatus;
  user: StaffLogin | null;
  created_at: string;
}

/** The body of POST staff/ and PATCH staff/<id>/. `user` is read on create only. */
export interface StaffWrite {
  staff_code: string;
  full_name: string;
  name_my: string;
  position: string;
  position_my: string;
  staff_type: StaffType;
  joined_on: string;
  left_on: string | null;
  phone: string;
  email: string;
  address: string;
  is_active: boolean;
  user?: number | null;
}

/** A login GET staff/account-options/ offers: active faculty, finance or school admin, not linked yet. */
export interface StaffAccountOption {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: Role;
}

export interface PersonRef {
  id: number;
  full_name: string;
}

/** A staff member as the attendance rows show them. */
export interface StaffBrief {
  id: number;
  staff_code: string;
  full_name: string;
  name_my: string;
  position: string;
  position_my: string;
  staff_type: StaffType;
  is_active: boolean;
}

/** One person on the day sheet. `status` null means not marked. */
export interface DayRow {
  staff: StaffBrief;
  status: MarkStatus | null;
  note: string;
  marked_by: PersonRef | null;
  updated_at: string | null;
}

export interface DaySheet {
  date: string;
  month_closed: boolean;
  rows: DayRow[];
}

/** One entry of PUT staff-attendance/day/. `status` null clears the mark. */
export interface DayEntry {
  staff: number;
  status: MarkStatus | null;
  note: string;
}

export interface MonthRow {
  staff: StaffBrief;
  present: number;
  late: number;
  absent: number;
  leave: number;
  marked: number;
  /** Of the school days marked, the days this person was on staff but not marked. */
  gaps: number;
}

export interface MonthView {
  year: number;
  month: number;
  closed: boolean;
  closed_at: string | null;
  closed_by: PersonRef | null;
  can_close: boolean;
  /** Distinct dates in the month on which anyone of the school was marked. */
  school_days_marked: number;
  rows: MonthRow[];
}
