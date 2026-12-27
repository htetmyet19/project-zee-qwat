// ALL sample data for the Parents demo. Everyone and everything here is
// fictional: a private high school (Grades 10 and 11) whose year runs June to
// March. Only _lib/data.ts and _lib/payments-sample.ts may import this file;
// delete it when the real API is connected.

import "server-only";

import type {
  AttendanceRecord,
  AttendanceStatus,
  Child,
  Exam,
  ExamResult,
  Homework,
  Invoice,
  Lesson,
  MoneyAccount,
  Notice,
  Payment,
  SubmittedPayment,
} from "./types";

/** The demo's fixed "today" (a Wednesday), so it looks the same on any day. */
export const TODAY = "2026-12-30";

export const SCHOOL_NAME = "Demo Private School";

export const CHILDREN: Child[] = [
  {
    id: "s-1001",
    name: "Aung Myat",
    studentId: "DPS-2026-0147",
    grade: "Grade 11",
    section: "A",
    rollNumber: 12,
    classTeacher: "Daw Hnin Wai",
    academicYear: "2026–2027",
  },
  {
    id: "s-1002",
    name: "Su Myat Noe",
    studentId: "DPS-2026-0215",
    grade: "Grade 10",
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
    grade: "Grade 11",
    section: "B",
    rollNumber: 19,
    classTeacher: "Daw Ei Phyu",
    academicYear: "2026–2027",
  },
];

/** The children linked to the demo parent, U Tun Tun. */
export const LINKED_CHILD_IDS = ["s-1001", "s-1002"];

// --- Attendance: every weekday is "present" unless listed as an exception ---

/** The school year opened on Monday 1 June 2026. */
const FIRST_DAY = "2026-06-01";
/** Public holidays that fall on a weekday. */
const CLOSED_DAYS = [
  "2026-07-29", // Full moon of Waso
  "2026-10-26", // Thadingyut
  "2026-10-27", // Thadingyut
  "2026-11-23", // Tazaungmone
  "2026-11-24", // Tazaungmone
  "2026-12-04", // National Day
  "2026-12-25", // Christmas Day
];

const ATTENDANCE_EXCEPTIONS: Record<string, Record<string, AttendanceStatus>> = {
  "s-1001": {
    "2026-06-17": "late",
    "2026-07-08": "excused",
    "2026-07-09": "excused",
    "2026-08-13": "late",
    "2026-09-03": "absent",
    "2026-09-22": "late",
    "2026-10-07": "excused",
    "2026-11-10": "late",
    "2026-11-18": "excused",
    "2026-12-09": "late",
    "2026-12-16": "absent",
    "2026-12-17": "excused",
  },
  "s-1002": {
    "2026-06-24": "late",
    "2026-07-21": "absent",
    "2026-08-05": "excused",
    "2026-08-06": "excused",
    "2026-09-16": "late",
    "2026-10-20": "absent",
    // Six days missed in November: 68% that month, but well above the school
    // minimum over the year, so there is no warning.
    "2026-11-05": "absent",
    "2026-11-09": "excused",
    "2026-11-10": "excused",
    "2026-11-11": "excused",
    "2026-11-12": "excused",
    "2026-11-13": "excused",
    "2026-12-11": "late",
    "2026-12-30": "late",
  },
  "s-1003": {
    "2026-08-19": "absent",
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
  { id: "h-2", childId: "s-1001", subject: "Mathematics", title: "Quadratic functions, exercise 6.2", dueDate: "2026-12-31", submitted: false },
  { id: "h-3", childId: "s-1001", subject: "Chemistry", title: "Lab report: acids and bases", dueDate: "2027-01-06", submitted: false },
  { id: "h-4", childId: "s-1001", subject: "Myanmar", title: "Poem summary", dueDate: "2026-12-22", submitted: true },
  { id: "h-5", childId: "s-1002", subject: "Physics", title: "Speed and velocity worksheet", dueDate: "2026-12-31", submitted: false },
  { id: "h-6", childId: "s-1002", subject: "English", title: "Reading passage 12", dueDate: "2026-12-28", submitted: true },
  { id: "h-7", childId: "s-1003", subject: "Biology", title: "Cell diagram", dueDate: "2026-12-31", submitted: false },
];

export const EXAMS: Exam[] = [
  { id: "e-1", childId: "s-1001", name: "January monthly test", subject: "Mathematics", date: "2027-01-11", startTime: "09:00", room: "Hall 1" },
  { id: "e-2", childId: "s-1001", name: "January monthly test", subject: "Physics", date: "2027-01-12", startTime: "09:00", room: "Hall 1" },
  { id: "e-3", childId: "s-1001", name: "January monthly test", subject: "Chemistry", date: "2027-01-13", startTime: "09:00", room: "Hall 1" },
  { id: "e-4", childId: "s-1001", name: "December monthly test", subject: "Mathematics", date: "2026-12-14", startTime: "09:00", room: "Hall 1" },
  { id: "e-5", childId: "s-1002", name: "January monthly test", subject: "Mathematics", date: "2027-01-11", startTime: "10:30", room: "Hall 2" },
  { id: "e-6", childId: "s-1002", name: "January monthly test", subject: "Biology", date: "2027-01-12", startTime: "10:30", room: "Hall 2" },
  { id: "e-7", childId: "s-1003", name: "January monthly test", subject: "Physics", date: "2027-01-12", startTime: "09:00", room: "Hall 1" },
];

/** Wednesday only, because the demo's "today" is a Wednesday. */
export const LESSONS: Lesson[] = [
  { childId: "s-1001", weekday: 3, startTime: "09:00", subject: "Mathematics", teacher: "Daw Hnin Wai", room: "Room 11A" },
  { childId: "s-1001", weekday: 3, startTime: "09:50", subject: "English", teacher: "Daw Ei Phyu", room: "Room 11A" },
  { childId: "s-1001", weekday: 3, startTime: "10:50", subject: "Physics", teacher: "U Zaw Lin", room: "Physics lab" },
  { childId: "s-1001", weekday: 3, startTime: "13:00", subject: "Chemistry", teacher: "Daw Khin Sandar", room: "Chemistry lab" },
  { childId: "s-1001", weekday: 3, startTime: "13:50", subject: "Myanmar", teacher: "U Min Thu", room: "Room 11A" },
  { childId: "s-1002", weekday: 3, startTime: "09:00", subject: "Myanmar", teacher: "U Min Thu", room: "Room 10B" },
  { childId: "s-1002", weekday: 3, startTime: "09:50", subject: "Mathematics", teacher: "Daw Hnin Wai", room: "Room 10B" },
  { childId: "s-1002", weekday: 3, startTime: "10:50", subject: "Biology", teacher: "U Aye Chan", room: "Biology lab" },
  { childId: "s-1002", weekday: 3, startTime: "13:00", subject: "English", teacher: "Daw Ei Phyu", room: "Room 10B" },
  { childId: "s-1003", weekday: 3, startTime: "09:00", subject: "Physics", teacher: "U Zaw Lin", room: "Physics lab" },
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
      { subject: "Physics", marks: 74, outOf: 100, grade: "B" },
      { subject: "Chemistry", marks: 62, outOf: 100, grade: "C" },
      { subject: "Biology", marks: 80, outOf: 100, grade: "A" },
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
      { subject: "Mathematics", marks: 81, outOf: 100, grade: "A" },
      { subject: "Physics", marks: 58, outOf: 100, grade: "C" },
      { subject: "Chemistry", marks: 47, outOf: 100, grade: "D" },
      { subject: "Biology", marks: 76, outOf: 100, grade: "B" },
    ],
  },
  {
    id: "r-4",
    childId: "s-1003",
    examName: "First-term examination",
    date: "2026-10-16",
    published: true,
    subjects: [{ subject: "Physics", marks: 66, outOf: 100, grade: "B" }],
  },
];

/** `childIds: null` is a whole-school notice. */
export const NOTICES: (Notice & { childIds: string[] | null })[] = [
  { id: "n-1", childIds: null, date: "2026-12-29", title: "School closed 1–4 January", body: "Classes start again on Tuesday 5 January." },
  { id: "n-2", childIds: ["s-1001", "s-1003"], date: "2026-12-28", title: "Grade 11 science practicals", body: "Physics and chemistry practicals run from 18 to 22 January." },
  { id: "n-3", childIds: ["s-1002"], date: "2026-12-24", title: "Grade 10 parent meeting", body: "Meet the class teachers on Saturday 16 January at 10:00." },
  { id: "n-4", childIds: null, date: "2026-12-21", title: "January test timetable published", body: "Monthly tests run from 11 to 14 January." },
];

// --- Fees ---

export const INVOICES: Invoice[] = [
  { id: "i-1", childId: "s-1001", number: "INV-2026-0187", title: "Admission fee", issueDate: "2026-05-18", dueDate: "2026-05-31", amount: 150000 },
  { id: "i-2", childId: "s-1001", number: "INV-2026-0311", title: "Term 1 tuition", issueDate: "2026-06-01", dueDate: "2026-06-30", amount: 1200000 },
  { id: "i-3", childId: "s-1001", number: "INV-2026-0874", title: "Term 2 tuition", issueDate: "2026-11-16", dueDate: "2026-12-15", amount: 1200000 },
  { id: "i-4", childId: "s-1001", number: "INV-2026-0951", title: "Examination fee", issueDate: "2026-12-14", dueDate: "2027-01-08", amount: 80000 },
  { id: "i-5", childId: "s-1001", number: "INV-2026-0968", title: "Science lab fee", issueDate: "2026-12-21", dueDate: "2027-01-15", amount: 60000 },
  { id: "i-6", childId: "s-1002", number: "INV-2026-0188", title: "Admission fee", issueDate: "2026-05-18", dueDate: "2026-05-31", amount: 150000 },
  { id: "i-7", childId: "s-1002", number: "INV-2026-0312", title: "Term 1 tuition", issueDate: "2026-06-01", dueDate: "2026-06-30", amount: 1000000 },
  { id: "i-8", childId: "s-1002", number: "INV-2026-0875", title: "Term 2 tuition", issueDate: "2026-11-16", dueDate: "2026-12-15", amount: 1000000 },
  { id: "i-9", childId: "s-1002", number: "INV-2026-0952", title: "Examination fee", issueDate: "2026-12-14", dueDate: "2027-01-08", amount: 80000 },
  { id: "i-10", childId: "s-1003", number: "INV-2026-0876", title: "Term 2 tuition", issueDate: "2026-11-16", dueDate: "2026-12-15", amount: 1200000 },
];

export const PAYMENTS: Payment[] = [
  { id: "p-1", childId: "s-1001", invoiceId: "i-1", receiptNumber: "RCT-2026-0141", date: "2026-05-25", method: "cash", amount: 150000 },
  { id: "p-2", childId: "s-1001", invoiceId: "i-2", receiptNumber: "RCT-2026-0298", date: "2026-06-24", method: "bank", amount: 1200000 },
  { id: "p-3", childId: "s-1001", invoiceId: "i-3", receiptNumber: "RCT-2026-0790", date: "2026-12-10", method: "wallet", amount: 700000 },
  { id: "p-4", childId: "s-1001", invoiceId: "i-4", receiptNumber: "RCT-2026-0845", date: "2026-12-22", method: "wallet", amount: 30000 },
  { id: "p-5", childId: "s-1002", invoiceId: "i-6", receiptNumber: "RCT-2026-0142", date: "2026-05-25", method: "cash", amount: 150000 },
  { id: "p-6", childId: "s-1002", invoiceId: "i-7", receiptNumber: "RCT-2026-0236", date: "2026-06-12", method: "bank", amount: 600000 },
  { id: "p-7", childId: "s-1002", invoiceId: "i-7", receiptNumber: "RCT-2026-0299", date: "2026-06-24", method: "bank", amount: 400000 },
  { id: "p-8", childId: "s-1002", invoiceId: "i-8", receiptNumber: "RCT-2026-0791", date: "2026-12-10", method: "bank", amount: 1000000 },
  { id: "p-9", childId: "s-1002", invoiceId: "i-9", receiptNumber: "RCT-2026-0846", date: "2026-12-22", method: "cash", amount: 80000 },
  { id: "p-10", childId: "s-1003", invoiceId: "i-10", receiptNumber: "RCT-2026-0802", date: "2026-12-14", method: "bank", amount: 1200000 },
];

// --- Payments that parents submit ---

/** Obviously fake, so nobody sends real money to them. */
export const MONEY_ACCOUNTS: MoneyAccount[] = [
  { id: "a-bank", kind: "bank", name_en: "Demo Bank", name_my: "နမူနာ ဘဏ်", account_name: "Demo Private School", number: "0000 0000 0000 0000" },
  { id: "a-wallet", kind: "wallet", name_en: "Demo Wallet", name_my: "နမူနာ ဝေါလက်", account_name: "Demo Private School", number: "09 000 000 000" },
  { id: "a-cash", kind: "cash", name_en: "School office", name_my: "ကျောင်းရုံး", account_name: "", number: "" },
];

/** Newest first: one that Finance didn't accept, and one it confirmed (payment p-4). */
export const SUBMITTED_PAYMENTS: SubmittedPayment[] = [
  {
    id: "sp-2",
    student: "s-1001",
    account: "a-bank",
    amount: 60000,
    date: "2026-12-23",
    reference: "DEMO-BANK-0002",
    payer_name: "U Tun Tun",
    payer_phone: "09000000001",
    payer_note: "",
    status: "rejected",
    note: "We could not find this transfer in the bank statement. Please check the reference number.",
    request_key: "00000000-0000-4000-8000-000000000002",
    requested: [{ invoice: "i-5", amount: 60000 }],
    receipt: null,
  },
  {
    id: "sp-1",
    student: "s-1001",
    account: "a-wallet",
    amount: 30000,
    date: "2026-12-22",
    reference: "DEMO-WALLET-0001",
    payer_name: "U Tun Tun",
    payer_phone: "09000000001",
    payer_note: "",
    status: "posted",
    note: "",
    request_key: "00000000-0000-4000-8000-000000000001",
    requested: [{ invoice: "i-4", amount: 30000 }],
    receipt: { id: "p-4", number: "RCT-2026-0845" },
  },
];
