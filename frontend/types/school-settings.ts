// Shapes of GET/PATCH /api/admin/school-settings/ (SchoolSettingsSerializer in
// backend/apps/schools/serializers.py).

export type AttendanceMode = "day" | "period";

export type SchoolWeek = "mon_fri" | "mon_sat";

/** The school's profile and school-wide rules. A school with no saved settings gets the defaults. */
export interface SchoolSettings {
  /** Set by ZeeQwat; read-only. */
  code: string;
  name: string;
  name_my: string;
  address_en: string;
  address_my: string;
  phone: string;
  email: string;
  attendance_mode: AttendanceMode;
  school_week: SchoolWeek;
  /** False until the timetable exists; the API then refuses a new `"period"`. */
  period_attendance_ready: boolean;
  /** ISO datetime, or null until the first save. */
  updated_at: string | null;
}

/** A PATCH body: any subset of the writable fields. */
export type SchoolSettingsUpdate = Partial<Omit<SchoolSettings, "code" | "period_attendance_ready" | "updated_at">>;
