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
