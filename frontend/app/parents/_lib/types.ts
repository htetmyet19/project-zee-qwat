// Shapes used by the Parents portal. Dates are "YYYY-MM-DD"; money is whole MMK.

export interface Child {
  id: string;
  name: string;
  studentId: string;
  grade: string;
  section: string;
  rollNumber: number;
  classTeacher: string;
  academicYear: string;
}

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

export interface AttendanceRecord {
  childId: string;
  date: string;
  status: AttendanceStatus;
}

export interface AttendanceSummary {
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
  /** Days that count as attended under _lib/attendance-rules.ts. */
  attended: number;
  /** Whole percentage of school days attended, or `null` when there are no records. */
  rate: number | null;
}

/** The school year so far, compared with the school minimum. */
export interface YearAttendance extends AttendanceSummary {
  minimumRate: number;
  belowMinimum: boolean;
}

export interface AttendanceMonth {
  /** "YYYY-MM" */
  month: string;
  /** This month only. */
  summary: AttendanceSummary;
  /** The whole school year so far, whichever month is open. */
  year: YearAttendance;
  /** Newest first; empty when the month has no records. */
  records: AttendanceRecord[];
  /** The nearest earlier and later months that have records. */
  previousMonth: string | null;
  nextMonth: string | null;
}

export interface Homework {
  id: string;
  childId: string;
  subject: string;
  title: string;
  dueDate: string;
  submitted: boolean;
}

export interface Exam {
  id: string;
  childId: string;
  name: string;
  subject: string;
  date: string;
  startTime: string;
  room: string;
}

export interface Lesson {
  childId: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  startTime: string;
  subject: string;
  teacher: string;
  room: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  date: string;
}

export interface ExamResult {
  id: string;
  childId: string;
  examName: string;
  date: string;
  /** Parents only ever see published results. */
  published: boolean;
  subjects: { subject: string; marks: number; outOf: number; grade: string }[];
}

export interface Invoice {
  id: string;
  childId: string;
  number: string;
  title: string;
  issueDate: string;
  dueDate: string;
  amount: number;
}

export type InvoiceStatus = "paid" | "partlyPaid" | "unpaid";

/** An invoice with its payments applied. */
export interface InvoiceView {
  id: string;
  number: string;
  title: string;
  dueDate: string;
  amount: number;
  paid: number;
  remaining: number;
  status: InvoiceStatus;
  /** Separate from `status`: an invoice can be partly paid and overdue. */
  overdue: boolean;
}

export type PaymentMethod = "cash" | "bank" | "wallet";

export interface Payment {
  id: string;
  childId: string;
  invoiceId: string;
  receiptNumber: string;
  date: string;
  method: PaymentMethod;
  amount: number;
}

export interface FeeSummary {
  balance: number;
  overdue: number;
  /** Earliest due date that has not passed yet and still has something to pay. */
  nextDueDate: string | null;
}

export interface FeesData {
  summary: FeeSummary;
  /** Still to pay first (soonest due first), then paid (newest first). */
  invoices: InvoiceView[];
  /** Newest first. */
  payments: { id: string; receiptNumber: string; date: string; method: PaymentMethod; amount: number; invoiceTitle: string }[];
}

export interface Receipt {
  schoolName: string;
  receiptNumber: string;
  date: string;
  method: PaymentMethod;
  amount: number;
  child: Child;
  invoice: { number: string; title: string };
}

export interface DashboardData {
  today: string;
  child: Child;
  /** The school year so far. */
  attendance: YearAttendance;
  /** This month so far. */
  attendanceThisMonth: AttendanceSummary;
  attendanceToday: AttendanceStatus | null;
  /** Not submitted yet, soonest due first. */
  homework: Homework[];
  /** Today or later, soonest first. */
  exams: Exam[];
  fees: FeeSummary;
  lessons: Lesson[];
  notices: Notice[];
  latestResult: ExamResult | null;
}
