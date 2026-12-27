// ALL sample data for the Faculty demo. Everyone and everything here is
// fictional. Only sample-api.ts may import this file; delete both when the
// real API is connected (pull request 2).
//
// It tells the same story as the Parents sample data: the teacher is Daw Hnin
// Wai, who teaches Mathematics to Aung Myat (Grade 11 A) and Su Myat Noe
// (Grade 10 B) at Demo Private School.

import type { AttendanceStatus } from "./attendance";
import { addDays, weekday } from "./dates";
import type {
  AttendanceCorrection,
  Bilingual,
  ClassRef,
  EventItem,
  FacultySettings,
  FileRef,
  GuardianRef,
  MarkSheetPage,
  MarkValue,
  NoticeItem,
  NotificationItem,
  Paper,
  Profile,
  RequestItem,
  Resource,
  SheetStatus,
  StudentRef,
  Submission,
  Thread,
} from "./types";

/** The demo's fixed "today" (a Wednesday, before the first lesson), so it looks the same on any day. */
export const TODAY = "2026-12-30";
export const NOW = `${TODAY}T08:40`;

const both = (en: string, my: string): Bilingual => ({ en, my });

export const TEACHER = both("Daw Hnin Wai", "ဒေါ်နှင်းဝေ");
const MIN_THU = both("U Min Thu", "ဦးမင်းသူ");
const ZAW_LIN = both("U Zaw Lin", "ဦးဇော်လင်း");

export const PROFILE: Profile = {
  name: TEACHER,
  staff_code: "T-101",
  status: "active",
  joined_on: "2024-06-03",
  school: "Demo Private School",
  phone: "09 555 0100",
  email: "teacher1@demo.zeeqwat.test",
  address: "Demo Street, Yangon",
};

export const APPROVED_HOSTS = ["wikipedia.org", "khanacademy.org"];

// --- School year ---

export const YEAR_STARTS = "2026-06-01";
export const TERMS = [
  { id: "term-2", name: both("Second term", "ဒုတိယစာသင်ကာလ"), starts: "2026-11-02", ends: "2027-03-12", current: true },
  { id: "term-1", name: both("First term", "ပထမစာသင်ကာလ"), starts: YEAR_STARTS, ends: "2026-10-23", current: false },
];
const CLOSED_DAYS = [
  "2026-07-29", "2026-10-26", "2026-10-27", "2026-11-23", "2026-11-24", "2026-12-04", "2026-12-25", "2027-01-01",
  "2027-01-04",
];
export const isSchoolDay = (date: string) => weekday(date) < 5 && !CLOSED_DAYS.includes(date);

// --- Classes and students ---

export const SUBJECTS = {
  maths: { id: "maths", name: both("Mathematics", "သင်္ချာ") },
  myanmar: { id: "myanmar", name: both("Myanmar", "မြန်မာစာ") },
  physics: { id: "physics", name: both("Physics", "ရူပဗေဒ") },
};

const classRef = (grade: number, section: string): ClassRef => ({
  id: `c-${grade}${section.toLowerCase()}`,
  grade,
  section,
  room: `${grade}${section}`,
});
const G10A = classRef(10, "A");
const G10B = classRef(10, "B");
const G11A = classRef(11, "A");
const G11B = classRef(11, "B");

export type SampleStudent = StudentRef & { guardians: GuardianRef[] };
export type SampleClass = ClassRef & { students: SampleStudent[] };

function student(number: number, code: number, en: string, my: string, guardian?: GuardianRef): SampleStudent {
  const mother: GuardianRef = { id: `g-${number}`, name: both(`Daw Mya (${en})`, `ဒေါ်မြ (${my})`), relation: "mother" };
  return {
    id: `s-${number}`,
    code: `DPS-2026-${String(code).padStart(4, "0")}`,
    name: both(en, my),
    guardians: [guardian ?? mother],
  };
}
const TUN_TUN: GuardianRef = { id: "g-1001", name: both("U Tun Tun", "ဦးထွန်းထွန်း"), relation: "father" };

/** The classes this teacher takes. Students are in the order a register lists them. */
export const CLASSES: SampleClass[] = [
  {
    ...G10A,
    students: [
      student(1101, 171, "Cherry", "ချယ်ရီ"),
      student(1102, 172, "Dwe Dwe", "ဒွေးဒွေး"),
      student(1103, 173, "Hla Hla", "လှလှ"),
      student(1104, 174, "Moe Kyaw", "မိုးကျော်"),
      student(1105, 175, "Nilar Oo", "နီလာဦး"),
      // This family asked not to be contacted through the portal.
      { ...student(1106, 176, "Soe Htut", "စိုးထွဋ်"), guardians: [] },
      student(1107, 177, "Zin Mar", "ဇင်မာ"),
    ],
  },
  {
    ...G10B,
    students: [
      student(1201, 211, "Ei Mon", "အိမွန်"),
      student(1202, 212, "Htet Aung", "ထက်အောင်"),
      student(1203, 213, "Khin Lay", "ခင်လေး"),
      student(1204, 214, "May Thu", "မေသူ"),
      student(1205, 216, "Nay Lin", "နေလင်း"),
      student(1002, 215, "Su Myat Noe", "စုမြတ်နိုး", TUN_TUN),
      student(1206, 217, "Wai Yan", "ဝေယံ"),
      student(1207, 218, "Yadanar", "ရတနာ"),
    ],
  },
  {
    ...G11A,
    students: [
      student(1001, 147, "Aung Myat", "အောင်မြတ်", TUN_TUN),
      student(1301, 148, "Aye Chan", "အေးချမ်း"),
      student(1302, 149, "Hnin Ei", "နှင်းအိ"),
      student(1303, 150, "Kyaw Zin", "ကျော်ဇင်"),
      student(1304, 151, "Min Khant", "မင်းခန့်"),
      student(1305, 152, "Phyu Phyu", "ဖြူဖြူ"),
      student(1306, 153, "Thiri", "သီရိ"),
      student(1307, 154, "Zaw Lin", "ဇော်လင်း"),
    ],
  },
];

// --- Timetable ---

interface Slot {
  id: string;
  weekdays: number[];
  period: number;
  starts: string;
  ends: string;
  class: ClassRef;
}
const EVERY_DAY = [0, 1, 2, 3, 4];
export const SLOTS: Slot[] = [
  { id: "p1", weekdays: EVERY_DAY, period: 1, starts: "09:00", ends: "09:45", class: G11A },
  { id: "p2", weekdays: EVERY_DAY, period: 2, starts: "09:50", ends: "10:35", class: G10B },
  { id: "p4", weekdays: EVERY_DAY, period: 4, starts: "13:00", ends: "13:45", class: G10A },
  { id: "p6", weekdays: [0, 3], period: 6, starts: "14:40", ends: "15:25", class: G11A },
];
/** Somebody else takes this teacher's lesson, or this teacher takes somebody else's. */
export const COVERED = [{ date: "2027-01-08", slot_id: "p1", other: ZAW_LIN, note: "Leave cover" }];
export const SUBSTITUTE = [
  {
    date: "2026-12-31", slot_id: "sub-1", period: 3, starts: "10:50", ends: "11:35", class: G10B,
    subject: SUBJECTS.myanmar, other: MIN_THU, note: "U Min Thu is at a training day",
  },
];

// --- Attendance ---

export interface SampleRegister {
  id: string;
  class_id: string;
  date: string;
  submitted_at: string;
  entries: Record<string, AttendanceStatus>;
  corrections: AttendanceCorrection[];
}

/** The two students that the Parents portal also shows. */
const KNOWN: Record<string, Record<string, AttendanceStatus>> = {
  "s-1001": {
    "2026-06-17": "late", "2026-07-08": "excused", "2026-07-09": "excused", "2026-08-13": "late",
    "2026-09-03": "absent", "2026-09-22": "late", "2026-10-07": "excused", "2026-11-10": "late",
    "2026-11-18": "excused", "2026-12-09": "late", "2026-12-16": "absent", "2026-12-17": "excused",
  },
  "s-1002": {
    "2026-06-24": "late", "2026-07-21": "absent", "2026-08-05": "excused", "2026-08-06": "excused",
    "2026-09-16": "late", "2026-10-20": "absent", "2026-11-05": "absent", "2026-11-09": "excused",
    "2026-11-10": "excused", "2026-11-11": "excused", "2026-11-12": "excused", "2026-11-13": "excused",
    "2026-12-11": "late",
  },
};

/** One register per class and school day, up to yesterday. Today is left open on purpose. */
function pastRegisters(): SampleRegister[] {
  const registers: SampleRegister[] = [];
  let count = 0;
  for (let date = YEAR_STARTS; date < TODAY; date = addDays(date, 1)) {
    if (!isSchoolDay(date)) {
      continue;
    }
    count += 1;
    for (const { id, students } of CLASSES) {
      const entries = students.map((item, index): [string, AttendanceStatus] => {
        const other = ({ 3: "late", 17: "absent", 29: "excused" } as const)[(index * 7 + count) % 41];
        return [item.id, item.id in KNOWN ? (KNOWN[item.id][date] ?? "present") : (other ?? "present")];
      });
      registers.push({
        id: `r-${id}-${date}`,
        class_id: id,
        date,
        submitted_at: `${date}T09:10`,
        entries: Object.fromEntries(entries),
        corrections: [],
      });
    }
  }
  return registers;
}

// --- Homework and teaching files ---

export interface SampleAssignment {
  id: string;
  class_id: string;
  title: string;
  instructions: string;
  due_at: string;
  max_points: number;
  attachment: FileRef | null;
  status: "draft" | "published";
  submissions: (Submission & { student_id: string })[];
}

function handedIn(
  id: string,
  student_id: string,
  submitted_at: string,
  text: string,
  more: Partial<Submission> = {},
): Submission & { student_id: string } {
  return { id, student_id, submitted_at, text, file: null, late: false, status: "submitted", points: null, feedback: "", ...more };
}

const ASSIGNMENTS: SampleAssignment[] = [
  {
    id: "a-3", class_id: G10A.id, title: "Sets and Venn diagrams",
    instructions: "Draw the diagrams for questions 1 to 6 on page 24.",
    due_at: "2027-01-07T16:00", max_points: 10, attachment: null, status: "draft", submissions: [],
  },
  {
    // Aung Myat still has to hand this in: his parent sees the same in the Parents portal.
    id: "a-2", class_id: G11A.id, title: "Quadratic functions, exercise 6.2",
    instructions: "Do questions 1 to 8. Show every step.",
    due_at: "2026-12-31T16:00", max_points: 20, attachment: null, status: "published",
    submissions: [
      handedIn("w-1", "s-1302", "2026-12-29T18:20", "I finished all eight. Question 7 was difficult."),
      handedIn("w-2", "s-1306", "2026-12-29T19:05", "Teacher, please check my graph for question 5."),
    ],
  },
  {
    id: "a-1", class_id: G10B.id, title: "Straight lines, exercise 4.1",
    instructions: "Find the slope and draw each line. Use graph paper.",
    due_at: "2026-12-28T16:00", max_points: 20, attachment: null, status: "published",
    submissions: [
      handedIn("w-3", "s-1201", "2026-12-28T10:15", "My graphs are in the file.", {
        file: { id: "f-1", name: "straight-lines.pdf", size: 184320 },
      }),
      handedIn("w-4", "s-1202", "2026-12-28T14:40", "Slopes: 2, -1, 1/2 and 0."),
      handedIn("w-5", "s-1204", "2026-12-28T18:30", "I am sorry it is late. I was at the clinic.", { late: true }),
      handedIn("w-6", "s-1205", "2026-12-27T17:10", "All answers are on page 3 of my book."),
      handedIn("w-7", "s-1002", "2026-12-27T19:45", "I checked each line with two points.", {
        status: "returned", points: 17, feedback: "Good work. Label both axes next time.",
      }),
      handedIn("w-8", "s-1207", "2026-12-26T09:30", "Done.", {
        status: "returned", points: 15, feedback: "Correct slopes. Show how you found them.",
      }),
    ],
  },
];

const RESOURCES: Resource[] = [
  {
    id: "res-1", class: G11A, subject: SUBJECTS.maths, kind: "note", title: "Quadratic functions in short",
    body: "y = ax² + bx + c\na > 0: opens up\na < 0: opens down", url: "", file: null, status: "published",
    updated_at: "2026-12-22T15:10",
  },
  {
    id: "res-2", class: G10B, subject: SUBJECTS.maths, kind: "worksheet", title: "Slope practice", body: "", url: "",
    file: { id: "f-2", name: "slope-practice.pdf", size: 96256 }, status: "published", updated_at: "2026-12-18T11:30",
  },
  {
    id: "res-3", class: G10A, subject: SUBJECTS.maths, kind: "link", title: "Sets: read before class", body: "",
    url: "https://en.wikipedia.org/wiki/Set_(mathematics)", file: null, status: "published",
    updated_at: "2026-12-15T08:20",
  },
];

// --- Exams and marks ---

const BANDS = [
  { label: "A", min_percent: 80 },
  { label: "B", min_percent: 65 },
  { label: "C", min_percent: 50 },
  { label: "D", min_percent: 40 },
  { label: "E", min_percent: 0 },
];

const paper = (
  id: string,
  exam: Bilingual,
  of: ClassRef,
  date: string,
  room: string,
  more: Partial<Paper> = {},
): Paper => ({
  id, exam, class: of, subject: SUBJECTS.maths, date, starts: "09:00", ends: "10:30", room, max_mark: 100, pass_mark: 40,
  decimal_places: 0, grade_bands: BANDS, ...more,
});

const JANUARY = both("January monthly test", "ဇန်နဝါရီ လပတ်စာမေးပွဲ");
const DECEMBER = both("December monthly test", "ဒီဇင်ဘာ လပတ်စာမေးပွဲ");
const FIRST_TERM = both("First-term examination", "ပထမစာသင်ကာလ စာမေးပွဲ");

export const EXAMS: { id: string; name: Bilingual; instructions: Bilingual; papers: Paper[] }[] = [
  {
    id: "e-jan",
    name: JANUARY,
    instructions: both(
      "Be in the room 15 minutes early. Count the papers before and after.",
      "၁၅ မိနစ် ကြိုတင်ရောက်ရှိပါ။ မေးခွန်းလွှာများကို မစမီနှင့် ပြီးနောက် ရေတွက်ပါ။",
    ),
    papers: [
      paper("jan-11a", JANUARY, G11A, "2027-01-11", "Hall 1"),
      paper("jan-10b", JANUARY, G10B, "2027-01-11", "Hall 2", { starts: "10:30", ends: "12:00" }),
      paper("jan-11b-physics", JANUARY, G11B, "2027-01-12", "Hall 1", { subject: SUBJECTS.physics }),
    ],
  },
  {
    id: "e-dec",
    name: DECEMBER,
    instructions: both(
      "Students bring their own pens. Phones stay in the office.",
      "ကျောင်းသားများ ကိုယ်ပိုင်ဘောပင် ယူလာပါ။ ဖုန်းများကို ရုံးခန်းတွင် ထားပါ။",
    ),
    papers: [
      paper("dec-11a", DECEMBER, G11A, "2026-12-14", "Hall 1"),
      paper("dec-10b", DECEMBER, G10B, "2026-12-14", "Hall 2", { max_mark: 40, pass_mark: 16, decimal_places: 1 }),
      paper("dec-10a", DECEMBER, G10A, "2026-12-15", "Hall 2", { max_mark: 40, pass_mark: 16, decimal_places: 1 }),
    ],
  },
  {
    id: "e-first",
    name: FIRST_TERM,
    instructions: both("", ""),
    papers: [
      paper("first-11a", FIRST_TERM, G11A, "2026-10-16", "Hall 1"),
      paper("first-10b", FIRST_TERM, G10B, "2026-10-15", "Hall 2"),
    ],
  },
];
/** This teacher's exam duties. The Grade 11 (B) paper is a duty only: they do not teach that class. */
export const DUTIES: Record<string, string> = { "jan-11b-physics": "invigilator" };

export interface SampleSheet {
  status: SheetStatus;
  version: number;
  /** Student ID -> value. A student without one is still to enter. */
  marks: Record<string, MarkValue>;
  corrections: MarkSheetPage["corrections"];
}

/** Marks in register order: a number, null for absent, undefined for not entered yet. */
function sheet(status: SheetStatus, classId: string, marks: (number | null | undefined)[]): SampleSheet {
  const { students } = CLASSES.find((item) => item.id === classId)!;
  return {
    status,
    version: 1,
    marks: Object.fromEntries(
      students.flatMap(({ id }, index) => {
        const mark = marks[index];
        return mark === undefined ? [] : [[id, { mark, absent: mark === null }]];
      }),
    ),
    corrections: [],
  };
}

// --- Requests, news, messages and leave ---

export type SampleNotice = NoticeItem & { mine: boolean };

const notice = (id: string, date: string, title: Bilingual, body: Bilingual, more: Partial<SampleNotice> = {}) => ({
  id, date: `${date}T09:00`, title, body, class: null, author: null, status: "published" as const, decision_note: "",
  mine: false, ...more,
});

const NOTICES: SampleNotice[] = [
  notice(
    "n-1", "2026-12-29",
    both("School closed 1–4 January", "ဇန်နဝါရီ ၁ ရက်မှ ၄ ရက်အထိ ကျောင်းပိတ်ပါမည်"),
    both("Classes start again on Tuesday 5 January.", "ဇန်နဝါရီ ၅ ရက်၊ အင်္ဂါနေ့တွင် ကျောင်းပြန်ဖွင့်ပါမည်။"),
  ),
  notice(
    "n-2", "2026-12-28",
    both("Bring your graph paper", "ဂရပ်စာရွက် ယူလာပါ"),
    both("We need it for exercise 6.2 on Thursday.", "ကြာသပတေးနေ့ လေ့ကျင့်ခန်း ၆.၂ အတွက် လိုအပ်ပါသည်။"),
    { class: G11A, author: TEACHER, mine: true },
  ),
  notice(
    "n-4", "2026-12-21",
    both("January test timetable published", "ဇန်နဝါရီ စာမေးပွဲ အချိန်ဇယား ထွက်ပါပြီ"),
    both("Monthly tests run from 11 to 14 January.", "လပတ်စာမေးပွဲများကို ဇန်နဝါရီ ၁၁ ရက်မှ ၁၄ ရက်အထိ ကျင်းပပါမည်။"),
  ),
];

export const EVENTS: EventItem[] = [
  {
    id: "ev-1", title: both("Grade 10 parent meeting", "ဒသမတန်း မိဘတွေ့ဆုံပွဲ"), place: both("Main hall", "ခန်းမကြီး"),
    starts_on: "2027-01-16", ends_on: "2027-01-16", duties: [both("Welcome desk", "ဧည့်ကြိုစားပွဲ")],
  },
  {
    id: "ev-2", title: both("Sports days", "အားကစားပွဲတော်"), place: both("School field", "ကျောင်းကွင်း"),
    starts_on: "2027-02-04", ends_on: "2027-02-05", duties: [],
  },
];

const REQUESTS: RequestItem[] = [
  {
    id: "q-1", kind: "leave", status: "approved", reason: "Family event", target_id: null, file: null,
    payload: { leave_type: "casual", starts_on: "2027-01-08", ends_on: "2027-01-08" },
    decision_note: "Approved. U Zaw Lin covers the 9:00 class.", created_at: "2026-12-28T12:15",
  },
];

const NOTIFICATIONS: NotificationItem[] = [
  { id: "nt-1", code: "message_received", params: {}, link: "/faculty/messages", read: false, created_at: "2026-12-29T19:30" },
  {
    id: "nt-2", code: "request_approved", params: { kind: "leave" }, link: "/faculty/leave", read: false,
    created_at: "2026-12-29T10:05",
  },
];

const HNIN_EI = CLASSES[2].students[2];
const THREADS: Thread[] = [
  {
    id: "m-1", channel: "student", subject: "Question about exercise 6.2", guardian: null,
    student: { id: HNIN_EI.id, code: HNIN_EI.code, name: HNIN_EI.name },
    messages: [
      {
        id: "m-1-1", sender: "student", body: "Teacher, do we draw the graph for every question?", status: "sent",
        created_at: "2026-12-29T19:30",
      },
    ],
  },
];

export const LEAVE_BALANCES = [
  { leave_type: "casual", allowed: 10, used: 2 },
  { leave_type: "medical", allowed: 30, used: 0 },
  { leave_type: "earned", allowed: 10, used: 0 },
];
const LATE_DAY = "2026-12-17";

/** The teacher's own check-ins for the last 30 days. */
export function ownAttendance() {
  return Array.from({ length: 30 }, (_, index) => addDays(TODAY, -1 - index))
    .filter(isSchoolDay)
    .map((date) => ({
      date,
      status: date === LATE_DAY ? "late" : "present",
      checked_in: date === LATE_DAY ? "08:50" : "08:20",
    }));
}

// --- Everything a teacher can change ---

const SETTINGS: FacultySettings = {
  preferred_language: "en",
  notifications: { decisions: true, notices: true, messages: true },
};

/** A fresh copy. It lives in memory only, so reloading the page starts the demo again. */
export function createSampleData() {
  const sheets: Record<string, SampleSheet> = {
    // Marks still to enter: some are missing.
    "dec-11a": sheet("draft", G11A.id, [42, 71, undefined, 88, undefined, 64, 90, undefined]),
    // Sent to the school office: locked, and a correction can be requested. 0 is a mark, null is absent.
    "dec-10a": sheet("submitted", G10A.id, [31.5, 28, 0, 36, null, 22.5, 33]),
    "first-11a": sheet("published", G11A.id, [91, 74, 83, 58, 67, 79, 88, 45]),
    "first-10b": sheet("published", G10B.id, [69, 77, 52, 90, 63, 81, null, 74]),
  };
  return structuredClone({
    registers: pastRegisters(),
    assignments: ASSIGNMENTS,
    resources: RESOURCES,
    sheets,
    questionPapers: {} as Record<string, FileRef>,
    notices: NOTICES,
    requests: REQUESTS,
    notifications: NOTIFICATIONS,
    threads: THREADS,
    remarks: [
      {
        id: "k-1", student_id: "s-1001", text: "Explains his steps clearly. Ready for harder problems.",
        author: TEACHER, created_at: "2026-12-10T15:20",
      },
    ],
    settings: SETTINGS,
  });
}
export type SampleData = ReturnType<typeof createSampleData>;
