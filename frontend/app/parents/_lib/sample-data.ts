// ALL sample data for the Parents demo. Everyone and everything here is
// fictional. Only _lib/data.ts may import this file; delete it when the real
// API is connected.

import type {
  AttendanceRecord,
  AttendanceStatus,
  Child,
  Exam,
  ExamResult,
  Homework,
  Invoice,
  Lesson,
  Notice,
  Payment,
} from "./types";

/** The demo's fixed "today" (a Wednesday), so it looks the same on any day. */
export const TODAY = "2026-12-30";

export const CHILDREN: Child[] = [
  {
    id: "s-1001",
    name: "Aung Myat",
    studentId: "DPS-2026-0147",
    grade: "Grade 8",
    section: "A",
    rollNumber: 12,
    classTeacher: "Daw Hnin Wai",
    academicYear: "2026–2027",
  },
  {
    id: "s-1002",
    name: "Su Myat Noe",
    studentId: "DPS-2026-0215",
    grade: "Grade 5",
    section: "B",
    rollNumber: 7,
    classTeacher: "U Min Thu",
    academicYear: "2026–2027",
  },
  // Another family's child: exists, but is not linked to the demo parent.
  {
    id: "s-1003",
    name: "Htet Arkar",
    studentId: "DPS-2026-0163",
    grade: "Grade 8",
    section: "B",
    rollNumber: 19,
    classTeacher: "Daw Ei Phyu",
    academicYear: "2026–2027",
  },
];

/** The children linked to the demo parent, U Tun Tun. */
export const LINKED_CHILD_IDS = ["s-1001", "s-1002"];

// --- Attendance: every weekday is "present" unless listed as an exception ---

const FIRST_DAY = "2026-11-02";
const CLOSED_DAYS = ["2026-11-24", "2026-12-04", "2026-12-25"];

const ATTENDANCE_EXCEPTIONS: Record<string, Record<string, AttendanceStatus>> = {
  "s-1001": {
    "2026-11-10": "late",
    "2026-11-18": "excused",
    "2026-12-09": "late",
    "2026-12-16": "absent",
    "2026-12-17": "excused",
  },
  "s-1002": {
    "2026-11-05": "absent",
    "2026-12-11": "late",
    "2026-12-30": "late",
  },
  "s-1003": {
    "2026-11-12": "absent",
    "2026-12-02": "absent",
    "2026-12-03": "absent",
  },
};

function schoolDays(): string[] {
  const days: string[] = [];
  const end = Date.parse(TODAY);
  for (let time = Date.parse(FIRST_DAY); time <= end; time += 24 * 60 * 60 * 1000) {
    const day = new Date(time);
    const iso = day.toISOString().slice(0, 10);
    const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
    if (!weekend && !CLOSED_DAYS.includes(iso)) {
      days.push(iso);
    }
  }
  return days;
}

export const ATTENDANCE: AttendanceRecord[] = Object.entries(ATTENDANCE_EXCEPTIONS).flatMap(
  ([childId, exceptions]) =>
    schoolDays().map((date) => ({ childId, date, status: exceptions[date] ?? "present" })),
);

// --- Learning ---

export const HOMEWORK: Homework[] = [
  { id: "h-1", childId: "s-1001", subject: "English", title: "Essay: a festival in my town", dueDate: "2026-12-29", submitted: false },
  { id: "h-2", childId: "s-1001", subject: "Mathematics", title: "Linear equations, exercise 6.2", dueDate: "2026-12-31", submitted: false },
  { id: "h-3", childId: "s-1001", subject: "Science", title: "Lab report: acids and bases", dueDate: "2027-01-05", submitted: false },
  { id: "h-4", childId: "s-1001", subject: "Myanmar", title: "Poem summary", dueDate: "2026-12-22", submitted: true },
  { id: "h-5", childId: "s-1002", subject: "Mathematics", title: "Fractions worksheet 4", dueDate: "2026-12-31", submitted: false },
  { id: "h-6", childId: "s-1002", subject: "English", title: "Spelling list 12", dueDate: "2026-12-28", submitted: true },
  { id: "h-7", childId: "s-1003", subject: "History", title: "Bagan timeline", dueDate: "2026-12-31", submitted: false },
];

export const EXAMS: Exam[] = [
  { id: "e-1", childId: "s-1001", name: "January monthly test", subject: "Mathematics", date: "2027-01-11", startTime: "09:00", room: "Hall 1" },
  { id: "e-2", childId: "s-1001", name: "January monthly test", subject: "English", date: "2027-01-12", startTime: "09:00", room: "Hall 1" },
  { id: "e-3", childId: "s-1001", name: "January monthly test", subject: "Science", date: "2027-01-13", startTime: "09:00", room: "Lab 2" },
  { id: "e-4", childId: "s-1001", name: "December monthly test", subject: "Mathematics", date: "2026-12-14", startTime: "09:00", room: "Hall 1" },
  { id: "e-5", childId: "s-1002", name: "January monthly test", subject: "Mathematics", date: "2027-01-11", startTime: "10:30", room: "Room 12" },
  { id: "e-6", childId: "s-1002", name: "January monthly test", subject: "Myanmar", date: "2027-01-12", startTime: "10:30", room: "Room 12" },
  { id: "e-7", childId: "s-1003", name: "January monthly test", subject: "History", date: "2027-01-14", startTime: "09:00", room: "Hall 2" },
];

/** Wednesday only, because the demo's "today" is a Wednesday. */
export const LESSONS: Lesson[] = [
  { childId: "s-1001", weekday: 3, startTime: "09:00", subject: "Mathematics", teacher: "Daw Hnin Wai", room: "Room 8A" },
  { childId: "s-1001", weekday: 3, startTime: "09:50", subject: "English", teacher: "Daw Ei Phyu", room: "Room 8A" },
  { childId: "s-1001", weekday: 3, startTime: "10:50", subject: "Science", teacher: "U Zaw Lin", room: "Lab 2" },
  { childId: "s-1001", weekday: 3, startTime: "13:00", subject: "Myanmar", teacher: "U Min Thu", room: "Room 8A" },
  { childId: "s-1002", weekday: 3, startTime: "09:00", subject: "Myanmar", teacher: "U Min Thu", room: "Room 5B" },
  { childId: "s-1002", weekday: 3, startTime: "09:50", subject: "Mathematics", teacher: "Daw Hnin Wai", room: "Room 5B" },
  { childId: "s-1002", weekday: 3, startTime: "10:50", subject: "Art", teacher: "Daw Ei Phyu", room: "Art room" },
  { childId: "s-1003", weekday: 3, startTime: "09:00", subject: "History", teacher: "U Zaw Lin", room: "Room 8B" },
];

export const RESULTS: ExamResult[] = [
  {
    id: "r-1",
    childId: "s-1001",
    examName: "First-term examination",
    date: "2026-10-16",
    published: true,
    subjects: [
      { subject: "Myanmar", marks: 78, outOf: 100, grade: "B" },
      { subject: "English", marks: 85, outOf: 100, grade: "A" },
      { subject: "Mathematics", marks: 91, outOf: 100, grade: "A" },
      { subject: "Science", marks: 74, outOf: 100, grade: "B" },
    ],
  },
  // Still a draft: must never appear in the portal.
  {
    id: "r-2",
    childId: "s-1001",
    examName: "December monthly test (draft)",
    date: "2026-12-14",
    published: false,
    subjects: [{ subject: "Mathematics", marks: 42, outOf: 100, grade: "D" }],
  },
  {
    id: "r-3",
    childId: "s-1002",
    examName: "First-term examination",
    date: "2026-10-15",
    published: true,
    subjects: [
      { subject: "Myanmar", marks: 88, outOf: 100, grade: "A" },
      { subject: "English", marks: 72, outOf: 100, grade: "B" },
      { subject: "Mathematics", marks: 80, outOf: 100, grade: "A" },
    ],
  },
  {
    id: "r-4",
    childId: "s-1003",
    examName: "First-term examination",
    date: "2026-10-16",
    published: true,
    subjects: [{ subject: "History", marks: 66, outOf: 100, grade: "C" }],
  },
];

/** `childIds: null` is a whole-school notice. */
export const NOTICES: (Notice & { childIds: string[] | null })[] = [
  { id: "n-1", childIds: null, date: "2026-12-29", title: "School closed on 1 January", body: "Classes start again on Monday 4 January." },
  { id: "n-2", childIds: ["s-1001", "s-1003"], date: "2026-12-28", title: "Grade 8 science fair", body: "Projects are on show in the hall on 15 January, 13:00–15:00." },
  { id: "n-3", childIds: ["s-1002"], date: "2026-12-24", title: "Grade 5 library week", body: "Please return borrowed books by 8 January." },
  { id: "n-4", childIds: null, date: "2026-12-21", title: "January test timetable published", body: "Monthly tests run from 11 to 14 January." },
];

// --- Fees ---

export const INVOICES: Invoice[] = [
  { id: "i-1", childId: "s-1001", number: "INV-2026-0311", title: "Term 1 tuition", issueDate: "2026-06-01", dueDate: "2026-06-30", amount: 900000 },
  { id: "i-2", childId: "s-1001", number: "INV-2026-0874", title: "Term 2 tuition", issueDate: "2026-11-16", dueDate: "2026-12-15", amount: 900000 },
  { id: "i-3", childId: "s-1001", number: "INV-2026-0951", title: "Examination and lab fee", issueDate: "2026-12-21", dueDate: "2027-01-08", amount: 60000 },
  { id: "i-4", childId: "s-1002", number: "INV-2026-0312", title: "Term 1 tuition", issueDate: "2026-06-01", dueDate: "2026-06-30", amount: 700000 },
  { id: "i-5", childId: "s-1002", number: "INV-2026-0875", title: "Term 2 tuition", issueDate: "2026-11-16", dueDate: "2026-12-15", amount: 700000 },
  { id: "i-6", childId: "s-1003", number: "INV-2026-0876", title: "Term 2 tuition", issueDate: "2026-11-16", dueDate: "2026-12-15", amount: 950000 },
];

export const PAYMENTS: Payment[] = [
  { id: "p-1", childId: "s-1001", invoiceId: "i-1", receiptNumber: "RCT-2026-0298", date: "2026-06-24", method: "bank", amount: 900000 },
  { id: "p-2", childId: "s-1001", invoiceId: "i-2", receiptNumber: "RCT-2026-0790", date: "2026-12-10", method: "wallet", amount: 500000 },
  { id: "p-3", childId: "s-1002", invoiceId: "i-4", receiptNumber: "RCT-2026-0299", date: "2026-06-24", method: "bank", amount: 700000 },
  { id: "p-4", childId: "s-1002", invoiceId: "i-5", receiptNumber: "RCT-2026-0791", date: "2026-12-10", method: "cash", amount: 700000 },
  { id: "p-5", childId: "s-1003", invoiceId: "i-6", receiptNumber: "RCT-2026-0802", date: "2026-12-14", method: "bank", amount: 950000 },
];
