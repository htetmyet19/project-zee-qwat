// Shapes of the JSON returned by the Django API (backend/apps/*/serializers.py).

export type Role = "super_admin" | "school_admin" | "finance" | "faculty" | "student" | "parent";

export type Language = "en" | "my";

export interface SchoolSummary {
  id: number;
  name: string;
  /** "" when not set. */
  name_my: string;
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

// ---- Academic setup and student records (admin slice 3) ----
// Shapes from the plan's API contract (docs/superpowers/plans/2026-12-27-academic-setup.md).
// Dates are "YYYY-MM-DD". Every `name_my` is a string, "" when not set, never null.

/** `/api/admin/academic-years/`. `is_current` changes only through `set-current/`. */
export interface AcademicYear {
  id: number;
  /** e.g. "2026–2027" (en dash). */
  name: string;
  name_my: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
}

/** `/api/admin/terms/`. `academic_year` is set on create only. */
export interface Term {
  id: number;
  academic_year: number;
  name: string;
  name_my: string;
  start_date: string;
  end_date: string;
}

/** `/api/admin/grades/`, ordered by `order`, then `name`. */
export interface Grade {
  id: number;
  name: string;
  name_my: string;
  order: number;
}

/** `/api/admin/sections/`. `academic_year` and `grade` are set on create only. */
export interface Section {
  id: number;
  academic_year: number;
  grade: number;
  name: string;
  name_my: string;
  /** "" when not set. */
  room: string;
  class_teacher: number | null;
  grade_name: string;
  /** Never blank: the grade's `name_my`, else its `name`. */
  grade_name_my: string;
  class_teacher_name: string | null;
  /** `null` with no class teacher, else whether that teacher's account is active. */
  class_teacher_is_active: boolean | null;
  /** e.g. "Grade 5 A". */
  display_name: string;
  /** Never blank, e.g. "ပဉ္စမတန်း A". */
  display_name_my: string;
}

/** `/api/admin/subjects/`. */
export interface Subject {
  id: number;
  name: string;
  name_my: string;
  /** "" when not set. */
  code: string;
}

/** `GET /api/admin/curriculum/` rows. */
export interface CurriculumEntry {
  id: number;
  academic_year: number;
  grade: number;
  subject: number;
  subject_name: string;
  /** Never blank: the subject's `name_my`, else its `name`. */
  subject_name_my: string;
}

/** Body and response of `PUT /api/admin/curriculum/`: the grade's whole subject set (sorted ids in the response). */
export interface CurriculumSet {
  academic_year: number;
  grade: number;
  subjects: number[];
}

/** `/api/admin/teaching-assignments/`. `academic_year` comes from the section. */
export interface TeachingAssignment {
  id: number;
  academic_year: number;
  section: number;
  subject: number;
  teacher: number;
  section_name: string;
  /** Never blank: the section's `display_name_my`. */
  section_name_my: string;
  subject_name: string;
  /** Never blank: the subject's `name_my`, else its `name`. */
  subject_name_my: string;
  teacher_name: string;
  teacher_is_active: boolean;
}

/** `GET /api/admin/teacher-options/` and `GET /api/admin/students/account-options/` (plain arrays), and a student's `user`. */
export interface PersonOption {
  id: number;
  full_name: string;
  email: string;
}

export type Gender = "male" | "female" | "other";

/** A student's enrolment in the selected year (default: the current year), including one with an `end_date`. */
export interface StudentEnrollmentSummary {
  id: number;
  academic_year: number;
  section: number;
  section_name: string;
  section_name_my: string;
  grade: number;
  roll_no: number | null;
  start_date: string;
  /** The last day at school, or `null`. */
  end_date: string | null;
}

/** `/api/admin/students/`. */
export interface Student {
  id: number;
  admission_no: string;
  full_name: string;
  name_my: string;
  date_of_birth: string;
  gender: Gender;
  admission_date: string | null;
  is_active: boolean;
  /** The linked student-role login, or `null`. */
  user: PersonOption | null;
  enrollment: StudentEnrollmentSummary | null;
}

/** `/api/admin/enrollments/`. `academic_year` comes from the section; `student` is set on create only. */
export interface Enrollment {
  id: number;
  academic_year: number;
  section: number;
  student: number;
  roll_no: number | null;
  start_date: string;
  /** The last day at school, or `null`. */
  end_date: string | null;
  section_name: string;
  section_name_my: string;
  student_name: string;
}

/**
 * A blocked delete: `400 {"detail": ..., "used_by": {"section": 2}}`. Keys are
 * `term`, `section`, `curriculumentry`, `teachingassignment`, `enrollment`, or
 * a later module's model name.
 */
export interface ProtectedErrorBody {
  detail: string;
  used_by: Record<string, number>;
}
