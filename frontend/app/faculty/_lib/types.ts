// The shapes every Faculty screen reads (see docs/faculty/phase-1.md).

import type { AttendanceStatus } from "@/app/faculty/_lib/attendance";

export interface Bilingual {
  en: string;
  my: string;
}
export interface ClassRef {
  id: string;
  name: Bilingual;
  room: string;
}
export interface SubjectRef {
  id: string;
  name: Bilingual;
}
export interface StudentRef {
  id: string;
  code: string;
  name: Bilingual;
}
export interface FileRef {
  id: string;
  name: string;
  size: number;
}
export type RequestStatus = "pending" | "approved" | "rejected";

export interface AttendanceSession {
  class: ClassRef;
  submitted: boolean;
}
export interface Dashboard {
  name: Bilingual;
  now: string;
  has_term: boolean;
  /** Only the classes this teacher is class teacher of. */
  attendance: AttendanceSession[];
  homework_to_check: number;
  marks_to_enter: { id: string; class: ClassRef; subject: SubjectRef; left: number }[];
  leave: { status: RequestStatus; starts_on: string; ends_on: string } | null;
}
export interface Profile {
  name: Bilingual;
  school: string;
  phone: string;
  email: string;
}
export interface AssignedClass extends ClassRef {
  class_teacher: boolean;
  subjects: SubjectRef[];
  /** null for an earlier year: old class lists stay closed. */
  students: StudentRef[] | null;
}
export interface Classes {
  years: { id: string; name: Bilingual; current: boolean }[];
  year_id: string | null;
  classes: AssignedClass[];
}
export interface RequestItem {
  id: string;
  kind: string;
  status: RequestStatus;
  reason: string;
  /** What was asked for; which parts are there depends on the kind. */
  payload: {
    phone?: string;
    class?: Bilingual;
    category?: string;
    leave_type?: string;
    starts_on?: string;
    ends_on?: string;
  };
  target_id: string | null;
  file: FileRef | null;
  decision_note: string;
  created_at: string;
}

export interface AttendanceOptions {
  date: string;
  today: string;
  first_day: string;
  sessions: AttendanceSession[];
}
export interface AttendanceCorrection {
  id: string;
  status: RequestStatus;
  reason: string;
  changes: { student_id: string; from: AttendanceStatus; to: AttendanceStatus }[];
  decision_note: string;
  created_at: string;
}
export interface RegisterPage {
  class: ClassRef;
  date: string;
  students: StudentRef[];
  register: {
    id: string;
    submitted_at: string;
    submitted_by: Bilingual;
    entries: Record<string, AttendanceStatus>;
    corrections: AttendanceCorrection[];
  } | null;
}
export interface AttendanceSummary {
  students: (StudentRef & { totals: Record<AttendanceStatus, number> })[];
}

export interface Assignment {
  id: string;
  class: ClassRef;
  subject: SubjectRef;
  title: string;
  instructions: string;
  due_at: string;
  max_points: number;
  attachment: FileRef | null;
  status: "draft" | "published";
  received: number;
  pending: number;
}
export interface Submission {
  id: string;
  text: string;
  file: FileRef | null;
  submitted_at: string;
  late: boolean;
  status: "submitted" | "returned";
  points: number | null;
  feedback: string;
}
export type AssignmentDetail = Assignment & { students: (StudentRef & { submission: Submission | null })[] };
export interface Resource {
  id: string;
  class: ClassRef;
  subject: SubjectRef;
  kind: "note" | "worksheet" | "link";
  title: string;
  body: string;
  url: string;
  file: FileRef | null;
  status: "draft" | "published" | "archived";
  updated_at: string;
}

export interface Paper {
  id: string;
  exam: Bilingual;
  class: ClassRef;
  subject: SubjectRef;
  date: string;
  starts: string;
  ends: string;
  room: string;
  max_mark: number;
  pass_mark: number;
  decimal_places: number;
  grade_bands: { label: string; min_percent: number }[];
}
export type SheetStatus = "not_started" | "draft" | "submitted" | "returned" | "approved" | "published";
export type PaperProgress = Paper & { status: SheetStatus; entered: number; students: number; open: boolean };
export interface MarkValue {
  mark: number | null;
  absent: boolean;
}
export interface MarkSheetPage {
  paper: Paper;
  open: boolean;
  status: SheetStatus;
  locked: boolean;
  version: number;
  review_note: string;
  students: (StudentRef & MarkValue)[];
  corrections: {
    id: string;
    status: RequestStatus;
    reason: string;
    changes: { student_id: string; from: MarkValue; to: MarkValue }[];
    decision_note: string;
    created_at: string;
  }[];
}
export interface Exams {
  today: string;
  exams: {
    id: string;
    name: Bilingual;
    instructions: Bilingual;
    papers: (Paper & {
      duty: string | null;
      can_submit_question_paper: boolean;
      question_paper: FileRef | null;
    })[];
  }[];
}

export interface StudentProgress extends StudentRef {
  class: ClassRef;
  attendance: Record<AttendanceStatus, number>;
  marks: (MarkValue & {
    id: string;
    exam: Bilingual;
    subject: SubjectRef;
    max_mark: number;
    published: boolean;
  })[];
  assignments: { id: string; title: string; subject: SubjectRef; points: number; max_points: number }[];
  remarks: { id: string; text: string; author: Bilingual; created_at: string }[];
  referrals: RequestItem[];
}
