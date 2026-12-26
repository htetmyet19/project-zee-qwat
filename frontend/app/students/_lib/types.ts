// Data shapes for the student portal. Everything except StudentRequest is a
// PROPOSED contract: the owning module has not built its API yet. See
// docs/modules/students/requirements-and-api-contracts.md.

/** Calendar date, `YYYY-MM-DD`. */
export type IsoDate = string;

/** Text written by the school in both languages. */
export interface Localized {
  en: string;
  my: string;
}

/** Myanmar, English and Mathematics are compulsory; a student takes three of the other six. */
export type SubjectId =
  | "myanmar"
  | "english"
  | "mathematics"
  | "physics"
  | "chemistry"
  | "biology"
  | "geography"
  | "history"
  | "economics"
  | "physical_education";

/** NRC, religion and ethnicity are left out on purpose: this portal has no need for them. */
export interface StudentDetails {
  student_no: string;
  roll_no: number;
  academic_year: string;
  grade: number;
  section: string;
  class_teacher: Localized;
  father_name: Localized;
  mother_name: Localized;
  date_of_birth: IsoDate;
  guardian_phone: string;
  address: Localized;
  subjects: { subject: SubjectId; teacher: Localized }[];
}

export interface Lesson {
  /** 1 = Monday … 5 = Friday. */
  weekday: number;
  period: number;
  starts_at: string;
  ends_at: string;
  subject: SubjectId;
  teacher: Localized;
}

export interface Holiday {
  date: IsoDate;
  name: Localized;
}

export interface Timetable {
  lessons: Lesson[];
  holidays: Holiday[];
}

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

export interface AttendanceDay {
  date: IsoDate;
  status: AttendanceStatus;
}

export interface Exam {
  id: number;
  name: Localized;
  papers: { subject: SubjectId; date: IsoDate; starts_at: string; room: Localized }[];
}

export interface SubjectMark {
  subject: SubjectId;
  /** Out of 100. */
  mark: number;
}

/** An unpublished result carries no marks at all: the server must not send them. */
export type ExamResult =
  | { id: number; name: Localized; published: false }
  | { id: number; name: Localized; published: true; marks: SubjectMark[] };

export interface Invoice {
  id: number;
  number: string;
  title: Localized;
  due_date: IsoDate;
  /** Whole kyats. */
  amount: number;
  paid: number;
}

export interface Payment {
  id: number;
  receipt_number: string;
  title: Localized;
  paid_on: IsoDate;
  amount: number;
  method: "cash" | "bank" | "wallet";
}

export interface Notice {
  id: number;
  title: Localized;
  body: Localized;
  date: IsoDate;
}

export const REQUEST_TYPES = ["leave", "attendance_correction", "details_correction", "result_query"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const LEAVE_REASONS = ["sick", "family", "religious", "other"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];

/** Real API: backend/apps/student_portal/serializers.py. */
export interface StudentRequest {
  id: number;
  type: RequestType;
  start_date: IsoDate | null;
  end_date: IsoDate | null;
  leave_reason: LeaveReason | "";
  guardian_informed: boolean;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  review_note: string;
  created_at: string;
  closed_at: string | null;
}
