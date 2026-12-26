// Shapes of the JSON returned by the Django API (backend/apps/*/serializers.py).

export type Role = "super_admin" | "school_admin" | "finance" | "faculty" | "student" | "parent";

export type Language = "en" | "my";

export interface SchoolSummary {
  id: number;
  name: string;
}

/** `GET /api/auth/me/` and `POST /api/auth/login/` (MeSerializer). */
export interface Me {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  preferred_language: Language;
  /** `null` only for `super_admin`. */
  school: SchoolSummary | null;
}

/** DRF PageNumberPagination envelope. */
export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// ---- Admin user management (backend Tasks 12-13) ----

/** Roles a school admin can assign (`SCHOOL_ROLES` in backend/apps/accounts/services.py). */
export type SchoolRole = Exclude<Role, "super_admin">;

/** `inactive` = deactivated; `pending` = active but hasn't set a password yet. */
export type UserStatus = "active" | "pending" | "inactive";

/** One-time set-up link, valid for 72 hours (ActivationLinkSerializer). */
export interface ActivationLink {
  url: string;
  /** ISO 8601 date-time. */
  expires_at: string;
}

/** `GET /api/admin/users/` rows and `GET /api/admin/users/<id>/` (SchoolUserSerializer). */
export interface SchoolUser {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: SchoolRole;
  preferred_language: Language;
  status: UserStatus;
  /** ISO 8601 date-time, `null` if the user has never signed in. */
  last_login: string | null;
  /** ISO 8601 date-time. */
  date_joined: string;
}

/** Body of `POST /api/admin/users/` and `PATCH /api/admin/users/<id>/` (SchoolUserWriteSerializer). */
export interface SchoolUserInput {
  email: string;
  full_name: string;
  phone: string;
  role: SchoolRole;
  preferred_language: Language;
}

/** `POST /api/admin/users/` → 201. The link is shown once and never returned again. */
export interface CreatedSchoolUser extends SchoolUser {
  activation_link: ActivationLink;
}

/** `PATCH /api/admin/users/<id>/`: only the fields that changed. */
export type SchoolUserPatch = Partial<SchoolUserInput>;

/**
 * `POST /api/admin/users/<id>/activate/` → 200. `activation_link` is set only
 * when the user has no usable password yet (shown once, like on create).
 */
export interface ActivatedSchoolUser {
  user: SchoolUser;
  activation_link: ActivationLink | null;
}

/** `POST /api/admin/users/<id>/reset-password/` → 200. The user becomes `pending`. */
export interface PasswordReset {
  activation_link: ActivationLink;
}

/** `GET /api/admin/users/<id>/login-history/` rows (LoginEventSerializer). */
export interface LoginEvent {
  id: number;
  success: boolean;
  ip_address: string | null;
  user_agent: string;
  /** ISO 8601 date-time. */
  created_at: string;
}

/** `GET /api/admin/audit-logs/` rows (AuditLogSerializer). */
export interface AuditLog {
  id: number;
  action: string;
  target_type: string;
  target_id: string;
  /** The target user's current full name; null when the target isn't a user or the user was deleted. */
  target_name: string | null;
  /** `{field: [old, new]}`; never contains `password` or `last_login`. */
  changes: Record<string, [unknown, unknown]>;
  ip_address: string | null;
  /** ISO 8601 date-time. */
  created_at: string;
  actor: { id: number; full_name: string } | null;
}

/** `GET /api/admin/dashboard/summary/`: active users in the admin's school. */
export interface DashboardSummary {
  students: number;
  teachers: number;
  staff: number;
}
