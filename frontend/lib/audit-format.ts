// Turning audit-log entries (GET /api/admin/audit-logs/) into display text.

import { SCHOOL_ROLES } from "@/lib/roles";
import type { AuditLog, Role } from "@/types/api";

/**
 * Every action the audit-log API records and filters by (`AuditAction` in
 * backend/apps/audit/models.py). Labels live under `audit.actions` in
 * messages/*.json; the dots nest, so `user.created` is `audit.actions.user.created`.
 */
export const AUDIT_ACTIONS = [
  "user.created",
  "user.updated",
  "user.role_changed",
  "user.activated",
  "user.deactivated",
  "user.password_reset",
  "user.account_set_up",
  // Academic setup and student records (admin slice 3).
  "academic_year.created",
  "academic_year.updated",
  "academic_year.deleted",
  "academic_year.set_current",
  "term.created",
  "term.updated",
  "term.deleted",
  "grade.created",
  "grade.updated",
  "grade.deleted",
  "section.created",
  "section.updated",
  "section.deleted",
  "subject.created",
  "subject.updated",
  "subject.deleted",
  "curriculum.updated",
  "teaching_assignment.created",
  "teaching_assignment.updated",
  "teaching_assignment.deleted",
  "student.created",
  "student.updated",
  "student.deleted",
  "student.account_linked",
  "student.account_unlinked",
  // Guardians and their links to students (admin slice 5).
  "guardian.created",
  "guardian.updated",
  "guardian.deleted",
  "guardian.account_linked",
  "guardian.account_unlinked",
  "guardian_link.created",
  "guardian_link.updated",
  "guardian_link.deleted",
  "enrollment.created",
  "enrollment.updated",
  "enrollment.deleted",
  // Teachers' work, and the school office's decisions about it (faculty).
  "attendance.submitted",
  "assignment.published",
  "submission.returned",
  "resource.published",
  "resource.archived",
  "question_paper.submitted",
  "marks.submitted",
  "marks.returned",
  "marks.approved",
  "marks.published",
  "student_remark.created",
  "teacher_request.created",
  "teacher_request.approved",
  "teacher_request.rejected",
  // School settings (admin slice 7).
  "school_settings.updated",
  // Faculty management (admin slice 6).
  "staff.created",
  "staff.updated",
  "staff.deleted",
  "staff.account_linked",
  "staff.account_unlinked",
  "staff_attendance.created",
  "staff_attendance.updated",
  "staff_attendance.deleted",
  "staff_attendance.month_closed",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}

/**
 * The fields an audit entry's `changes` can hold: users (`EDITABLE_FIELDS` in
 * backend/apps/accounts/services.py), then the academic records and guardians
 * (each viewset's `audit_fields`; a link's `user` holds the account's email),
 * then the teachers' records (`date`, `status`).
 * Labels live under `audit.fields`.
 */
export const AUDIT_FIELDS = [
  "email",
  "full_name",
  "phone",
  "role",
  "preferred_language",
  "name",
  "name_my",
  "start_date",
  "end_date",
  "is_current",
  "academic_year",
  "order",
  "grade",
  "room",
  "class_teacher",
  "code",
  "subjects",
  "section",
  "subject",
  "teacher",
  "admission_no",
  "date_of_birth",
  "gender",
  "admission_date",
  "is_active",
  "user",
  "student",
  "guardian",
  "relation",
  "pays_fees",
  "teachers_may_contact",
  "roll_no",
  "date",
  "status",
  "address_en",
  "address_my",
  "attendance_mode",
  "school_week",
  // Faculty management (admin slice 6).
  "staff_code",
  "position",
  "position_my",
  "staff_type",
  "joined_on",
  "left_on",
  "address",
  "note",
  "year",
  "month",
] as const;

export type AuditField = (typeof AUDIT_FIELDS)[number];

const ROLES: readonly string[] = ["super_admin", ...SCHOOL_ROLES] satisfies Role[];
const LANGUAGES = ["en", "my"] as const;

/**
 * Translated labels for formatChanges, made with next-intl by the caller (see
 * app/admin/audit-log/page.tsx): field names from `audit.fields.*`, roles
 * from `roles.*`, languages from `language.english` / `language.burmese`.
 * Passing them in keeps this module free of React.
 */
export interface AuditLabels {
  field: (field: AuditField) => string;
  role: (role: Role) => string;
  language: (language: (typeof LANGUAGES)[number]) => string;
}

const EMPTY = "—";

function isAuditField(field: string): field is AuditField {
  return (AUDIT_FIELDS as readonly string[]).includes(field);
}

/** A role or language code in the UI language; anything else as it is. */
function formatFieldValue(field: string, value: unknown, labels: AuditLabels): string {
  if (field === "role" && typeof value === "string" && ROLES.includes(value)) {
    return labels.role(value as Role);
  }
  if (field === "preferred_language" && (value === "en" || value === "my")) {
    return labels.language(value);
  }
  return formatValue(value);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return EMPTY;
  }
  if (typeof value === "string") {
    return value.trim() === "" ? EMPTY : value;
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

/**
 * `{full_name: ["Old", "New"], role: ["faculty", "finance"]}` →
 * `"Full name: Old → New; Role: Faculty → Finance"`, with field names, roles
 * and languages from `labels` (so in the UI language). Unknown fields and
 * values show as they are; null or blank values as `—`; no changes give `""`.
 */
export function formatChanges(changes: Record<string, [unknown, unknown]>, labels: AuditLabels): string {
  return Object.entries(changes)
    .map(([field, [before, after]]) => {
      const name = isAuditField(field) ? labels.field(field) : field;
      return `${name}: ${formatFieldValue(field, before, labels)} → ${formatFieldValue(field, after, labels)}`;
    })
    .join("; ");
}

/**
 * The target user's name: the API's `target_name` (their current name) first.
 * When that is null (the user was deleted), the entry itself may still tell
 * us: users who acted on themselves (setting up their account), or a
 * `full_name` in the changes (the new one). `null` otherwise, or when the
 * target isn't a user.
 */
export function auditTargetName(log: AuditLog): string | null {
  if (log.target_type !== "user") {
    return null;
  }
  if (log.target_name) {
    return log.target_name;
  }
  if (log.actor && String(log.actor.id) === log.target_id) {
    return log.actor.full_name;
  }
  const fullName = Object.hasOwn(log.changes, "full_name") ? log.changes.full_name?.[1] : undefined;
  return typeof fullName === "string" && fullName.trim() !== "" ? fullName : null;
}
