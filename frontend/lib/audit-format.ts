// Turning audit-log entries (GET /api/admin/audit-logs/) into display text.

import type { AuditLog } from "@/types/api";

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
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}

const EMPTY = "—";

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
 * `"full_name: Old → New; role: faculty → finance"`. Null or blank values show
 * as `—`; no changes give `""`.
 */
export function formatChanges(changes: Record<string, [unknown, unknown]>): string {
  return Object.entries(changes)
    .map(([field, [before, after]]) => `${field}: ${formatValue(before)} → ${formatValue(after)}`)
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
