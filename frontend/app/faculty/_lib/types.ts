// The shapes every Faculty screen reads (see docs/faculty/phase-1.md).

import type { AttendanceStatus } from "@/app/faculty/_lib/attendance";

export interface Bilingual {
  en: string;
  my: string;
}
export interface ClassRef {
  id: string;
  grade: number;
  section: string;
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

export interface TeacherContext {
  name: Bilingual;
  today: string;
  attendance_mode: "day" | "period";
  unread: number;
}
export interface Lesson {
  slot_id: string;
  date: string;
  period: number;
  starts: string;
  ends: string;
  room: string;
  class: ClassRef;
  subject: SubjectRef;
  role: "own" | "covered" | "substitute";
  note: string;
  other: Bilingual | null;
}
export type DashboardLesson = Lesson & { attendance: "open" | "submitted" | null };
export interface NoticeItem {
  id: string;
  title: Bilingual;
  body: Bilingual;
  class: ClassRef | null;
  author: Bilingual | null;
  status: "draft" | "pending" | "published" | "rejected";
  decision_note: string;
  date: string;
}
export interface Dashboard {
  now: string;
  has_term: boolean;
  lessons: DashboardLesson[];
  focus: (DashboardLesson & { when: "now" | "next" | "unfinished" | "later" }) | null;
  counts: {
    registers_total: number;
    registers_done: number;
    pending_grading: number;
    upcoming_classes: number;
  };
  marks_to_enter: { id: string; class: ClassRef; subject: SubjectRef; left: number }[];
  leave: { status: RequestStatus; starts_on: string; ends_on: string } | null;
  notices: NoticeItem[];
}
export interface Profile {
  name: Bilingual;
  staff_code: string;
  status: "active" | "inactive";
  joined_on: string;
  school: string;
  phone: string;
  email: string;
  address: string;
}
export interface AssignedClass extends ClassRef {
  subjects: (SubjectRef & { weekly_periods: number })[];
  /** null when the school keeps old rosters closed. */
  students: StudentRef[] | null;
}
export interface Classes {
  terms: { id: string; name: Bilingual; current: boolean }[];
  term_id: string | null;
  classes: AssignedClass[];
  weekly_periods: number;
}
export interface Timetable {
  today: string;
  lessons: Lesson[];
}
export interface RequestItem {
  id: string;
  kind: string;
  status: RequestStatus;
  reason: string;
  payload: Record<string, string | number>;
  target_id: string | null;
  file: FileRef | null;
  decision_note: string;
  created_at: string;
}

export interface AttendanceSession {
  class: ClassRef;
  slot_id: string | null;
  lesson: Lesson | null;
  submitted: boolean;
}
export interface AttendanceOptions {
  mode: "day" | "period";
  date: string;
  today: string;
  term_starts: string;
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
export interface RegisterPage extends AttendanceSession {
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
  exams: {
    id: string;
    name: Bilingual;
    instructions: Bilingual;
    papers: (Paper & {
      duty: string | null;
      teaching: boolean;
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

export interface Notices {
  can_draft: boolean;
  needs_approval: boolean;
  published: NoticeItem[];
  mine: NoticeItem[];
}
export interface EventItem {
  id: string;
  title: Bilingual;
  place: Bilingual;
  starts_on: string;
  ends_on: string;
  duties: Bilingual[];
}
export interface NotificationItem {
  id: string;
  code: string;
  params: { kind?: string };
  link: string;
  read: boolean;
  created_at: string;
}
export interface LeavePage {
  attendance: { date: string; status: string; checked_in: string | null }[];
  balances: { leave_type: string; allowed: number; used: number }[] | null;
  requests: (RequestItem & { lessons?: Lesson[] })[];
}

export interface GuardianRef {
  id: string;
  name: Bilingual;
  relation: string;
}
export interface Recipients {
  needs_review: boolean;
  students: (StudentRef & { class: ClassRef; guardians: GuardianRef[] })[];
}
export interface Thread {
  id: string;
  channel: "guardian" | "student" | "admin";
  subject: string;
  student: StudentRef | null;
  guardian: GuardianRef | null;
  messages: { id: string; sender: string; body: string; status: "pending" | "sent" | "rejected"; created_at: string }[];
}
export interface FacultySettings {
  preferred_language: "en" | "my";
  notifications: { decisions: boolean; notices: boolean; messages: boolean };
}
export interface SignIn {
  id: number;
  device: string;
  success: boolean;
  created_at: string;
}
