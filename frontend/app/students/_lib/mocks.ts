// SAMPLE DATA ONLY. Invented people, marks and amounts, for features whose
// owning module has no API yet. Loaded only through services.ts, which refuses
// to load it in a production build. It describes the same sample student as
// the Parents module's sample data, so the two portals agree in a demo.

import { addDays, todayInYangon, weekdayOf } from "./dates";
import type {
  AttendanceDay,
  AttendanceStatus,
  Exam,
  ExamResult,
  Holiday,
  Invoice,
  Lesson,
  Notice,
  Payment,
  StudentDetails,
  SubjectId,
  Timetable,
} from "./types";

const both = (en: string, my: string) => ({ en, my });

const TEACHERS = {
  myanmar: both("U Min Thu", "ဦးမင်းသူ"),
  english: both("Daw Ei Phyu", "ဒေါ်အိဖြူ"),
  mathematics: both("Daw Hnin Wai", "ဒေါ်နှင်းဝေ"),
  physics: both("U Zaw Lin", "ဦးဇော်လင်း"),
  chemistry: both("Daw Khin Sandar", "ဒေါ်ခင်စန္ဒာ"),
  biology: both("Daw Thida Aye", "ဒေါ်သီတာအေး"),
  physical_education: both("U Ko Ko Naing", "ဦးကိုကိုနိုင်"),
};
type SampleSubject = keyof typeof TEACHERS;

export function details(): StudentDetails {
  const examSubjects: SampleSubject[] = ["myanmar", "english", "mathematics", "physics", "chemistry", "biology"];
  return {
    student_no: "DPS-2026-0147",
    roll_no: 12,
    academic_year: "2026–2027",
    grade: 11,
    section: "A",
    class_teacher: TEACHERS.mathematics,
    father_name: both("U Sample", "ဦးနမူနာ"),
    mother_name: both("Daw Sample", "ဒေါ်နမူနာ"),
    date_of_birth: "2010-06-15",
    guardian_phone: "09 000 000 000",
    address: both("Sample Street, Hlaing Township, Yangon", "နမူနာလမ်း၊ လှိုင်မြို့နယ်၊ ရန်ကုန်မြို့"),
    subjects: examSubjects.map((subject) => ({ subject, teacher: TEACHERS[subject] })),
  };
}

// Eight periods of 45 minutes, 8:45 to 15:45, with lunch after the fourth.
const PERIODS = [
  ["08:45", "09:30"],
  ["09:30", "10:15"],
  ["10:15", "11:00"],
  ["11:00", "11:45"],
  ["12:45", "13:30"],
  ["13:30", "14:15"],
  ["14:15", "15:00"],
  ["15:00", "15:45"],
];

const SUBJECT_BY_LETTER: Record<string, SampleSubject> = {
  M: "myanmar",
  E: "english",
  A: "mathematics",
  P: "physics",
  C: "chemistry",
  B: "biology",
  X: "physical_education",
};
/** One string per day, Monday to Friday; one letter per period. */
const WEEK = ["MEAPCBAE", "EAMBPCMP", "AMECBPXA", "PCAMEBAC", "BEAPMCXB"];

const HOLIDAYS: Holiday[] = [
  { date: "2026-11-24", name: both("Full Moon Day of Tazaungmon", "တန်ဆောင်မုန်းလပြည့်နေ့") },
  { date: "2026-12-04", name: both("National Day", "အမျိုးသားနေ့") },
  { date: "2026-12-25", name: both("Christmas Day", "ခရစ္စမတ်နေ့") },
  { date: "2027-01-01", name: both("New Year's Day", "နှစ်သစ်ကူးနေ့") },
  { date: "2027-01-04", name: both("Independence Day", "လွတ်လပ်ရေးနေ့") },
  { date: "2027-02-12", name: both("Union Day", "ပြည်ထောင်စုနေ့") },
  { date: "2027-03-02", name: both("Peasants' Day", "တောင်သူလယ်သမားနေ့") },
];

export function timetable(): Timetable {
  const lessons: Lesson[] = WEEK.flatMap((letters, day) =>
    PERIODS.map(([starts_at, ends_at], index) => {
      const subject = SUBJECT_BY_LETTER[letters[index]];
      return { weekday: day + 1, period: index + 1, starts_at, ends_at, subject, teacher: TEACHERS[subject] };
    }),
  );
  return { lessons, holidays: HOLIDAYS };
}

const ATTENDANCE_FROM = "2026-11-02";
const NOT_PRESENT: Record<string, AttendanceStatus> = {
  "2026-11-10": "late",
  "2026-11-18": "excused",
  "2026-12-09": "late",
  "2026-12-16": "absent",
  "2026-12-17": "excused",
};

/** Every school day up to yesterday, oldest first. */
export function attendance(): AttendanceDay[] {
  const today = todayInYangon();
  const closed = new Set(HOLIDAYS.map((holiday) => holiday.date));
  const days: AttendanceDay[] = [];
  for (let date = ATTENDANCE_FROM; date < today; date = addDays(date, 1)) {
    if (weekdayOf(date) <= 5 && !closed.has(date)) {
      days.push({ date, status: NOT_PRESENT[date] ?? "present" });
    }
  }
  return days;
}

export function exams(): Exam[] {
  const paper = (subject: SubjectId, date: string) => ({
    subject,
    date,
    starts_at: "09:00",
    room: both("Hall 1", "ခန်းမ ၁"),
  });
  return [
    {
      id: 1,
      name: both("January monthly test", "ဇန်နဝါရီ လပတ်စာမေးပွဲ"),
      papers: [
        paper("mathematics", "2027-01-11"),
        paper("physics", "2027-01-12"),
        paper("chemistry", "2027-01-13"),
      ],
    },
  ];
}

/** Newest first. */
export function results(): ExamResult[] {
  return [
    { id: 2, name: both("December monthly test", "ဒီဇင်ဘာ လပတ်စာမေးပွဲ"), published: false },
    {
      id: 1,
      name: both("First-term exam, October 2026", "ပထမကာလ စာမေးပွဲ၊ အောက်တိုဘာ ၂၀၂၆"),
      published: true,
      marks: [
        { subject: "myanmar", mark: 78 },
        { subject: "english", mark: 85 },
        { subject: "mathematics", mark: 91 },
        { subject: "physics", mark: 74 },
        { subject: "chemistry", mark: 62 },
        { subject: "biology", mark: 80 },
      ],
    },
  ];
}

const FEES = {
  admission: both("Admission fee", "ကျောင်းဝင်ကြေး"),
  term1: both("Term 1 school fee", "ပထမကာလ ကျောင်းလခ"),
  term2: both("Term 2 school fee", "ဒုတိယကာလ ကျောင်းလခ"),
  exam: both("Exam fee", "စာမေးပွဲကြေး"),
  lab: both("Science practical fee", "လက်တွေ့ခန်းကြေး"),
};

/** Soonest due date first. */
export function invoices(): Invoice[] {
  return [
    { id: 1, number: "INV-2026-0141", title: FEES.admission, due_date: "2026-05-31", amount: 150_000, paid: 150_000 },
    { id: 2, number: "INV-2026-0298", title: FEES.term1, due_date: "2026-06-30", amount: 1_200_000, paid: 1_200_000 },
    { id: 3, number: "INV-2026-0874", title: FEES.term2, due_date: "2026-12-15", amount: 1_200_000, paid: 700_000 },
    { id: 4, number: "INV-2026-0951", title: FEES.exam, due_date: "2027-01-08", amount: 80_000, paid: 30_000 },
    { id: 5, number: "INV-2026-0968", title: FEES.lab, due_date: "2027-01-15", amount: 60_000, paid: 0 },
  ];
}

/** Newest first. */
export function payments(): Payment[] {
  return [
    { id: 4, receipt_number: "RCT-2026-0845", title: FEES.exam, paid_on: "2026-12-22", amount: 30_000, method: "wallet" },
    { id: 3, receipt_number: "RCT-2026-0790", title: FEES.term2, paid_on: "2026-12-10", amount: 700_000, method: "wallet" },
    { id: 2, receipt_number: "RCT-2026-0298", title: FEES.term1, paid_on: "2026-06-24", amount: 1_200_000, method: "bank" },
    { id: 1, receipt_number: "RCT-2026-0141", title: FEES.admission, paid_on: "2026-05-25", amount: 150_000, method: "cash" },
  ];
}

/** Newest first. */
export function notices(): Notice[] {
  return [
    {
      id: 3,
      date: "2026-12-24",
      title: both("School closed from 1 to 4 January", "ဇန်နဝါရီ ၁ ရက်မှ ၄ ရက်အထိ ကျောင်းပိတ်ပါမည်"),
      body: both(
        "The school is closed for New Year and Independence Day. Lessons start again on Tuesday, 5 January.",
        "နှစ်သစ်ကူးနေ့နှင့် လွတ်လပ်ရေးနေ့အတွက် ကျောင်းပိတ်ပါမည်။ ဇန်နဝါရီ ၅ ရက်၊ အင်္ဂါနေ့တွင် ကျောင်းပြန်ဖွင့်ပါမည်။",
      ),
    },
    {
      id: 2,
      date: "2026-12-22",
      title: both("January test dates are ready", "ဇန်နဝါရီ လပတ်စာမေးပွဲ ရက်များ ထွက်ပါပြီ"),
      body: both(
        "The Grade 11 monthly test is from 11 to 13 January. See Exams & Results for the times.",
        "Grade 11 လပတ်စာမေးပွဲကို ဇန်နဝါရီ ၁၁ ရက်မှ ၁၃ ရက်အထိ ကျင်းပပါမည်။ အချိန်များကို စာမေးပွဲနှင့် ရမှတ် စာမျက်နှာတွင် ကြည့်ပါ။",
      ),
    },
    {
      id: 1,
      date: "2026-12-18",
      title: both("Grade 11 science practicals", "Grade 11 သိပ္ပံ လက်တွေ့သင်ခန်းစာများ"),
      body: both(
        "Physics, Chemistry and Biology practicals are from 18 to 22 January.",
        "ရူပဗေဒ၊ ဓာတုဗေဒနှင့် ဇီဝဗေဒ လက်တွေ့သင်ခန်းစာများကို ဇန်နဝါရီ ၁၈ ရက်မှ ၂၂ ရက်အထိ ပြုလုပ်ပါမည်။",
      ),
    },
  ];
}
