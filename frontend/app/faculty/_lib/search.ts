// Search for the Faculty portal. It runs in the browser on lists the teacher
// may already see, so it answers at once on a slow connection and can never
// show another teacher's students.

import { toLatinDigits } from "./digits";

export interface SearchItem {
  id: string;
  label: string;
  detail?: string;
  href: string;
  /** Everything the item can be found by, in both languages. */
  words: string[];
}

function normalize(text: string): string {
  return toLatinDigits(text.normalize("NFC").toLowerCase())
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Every place a word may start, with the rest joined on: "grade 5 a" gives
 * "grade5a", "5a" and "a". So "5a" and "grade 5" match, but the 5 inside
 * "DEMO-0015" does not.
 */
function starts(text: string): string[] {
  const words = normalize(text).split(" ");
  return words.map((_, index) => words.slice(index).join(""));
}

/** Burmese is written without spaces between words, so it may match anywhere. */
const BURMESE = /\p{Script=Myanmar}/u;

/** Items that match every word of the query. Labels that start with the query come first. */
export function searchItems(items: SearchItem[], query: string): SearchItem[] {
  const text = normalize(query);
  if (text === "") {
    return [];
  }
  const parts = text.split(" ");
  const matches = items.filter((item) => {
    const all = item.words.flatMap(starts);
    return parts.every((part) =>
      all.some((word) => (BURMESE.test(part) ? word.includes(part) : word.startsWith(part))),
    );
  });
  const first = (item: SearchItem) => normalize(item.label).startsWith(text);
  return [...matches.filter(first), ...matches.filter((item) => !first(item))];
}

/** What a teacher may want to do. Labels are `faculty.search.tasks.<key>`; words are only matched, never shown. */
export const FACULTY_TASKS = [
  {
    key: "attendance",
    href: "/faculty/attendance",
    words: "attendance absent present late roll call register ကျောင်းတက် တက်ရောက်မှု ကျောင်းခေါ်ချိန် ပျက် ပျက်ကွက် နောက်ကျ",
  },
  {
    key: "homework",
    href: "/faculty/assignments",
    words: "homework assignment exercise check grade return အိမ်စာ လေ့ကျင့်ခန်း စစ်",
  },
  { key: "marks", href: "/faculty/marks", words: "marks score result exam grade enter အမှတ် ရလဒ် အောင်စာရင်း စာမေးပွဲ" },
  {
    key: "timetable",
    href: "/faculty/timetable",
    words: "timetable schedule period lesson today week substitute အချိန်ဇယား အတန်းချိန် အစားထိုး",
  },
  {
    key: "student",
    href: "/faculty/progress",
    words: "student record progress remark report ကျောင်းသား ကျောင်းသူ မှတ်တမ်း တိုးတက်မှု မှတ်ချက်",
  },
  {
    key: "message",
    href: "/faculty/messages",
    words: "message parent guardian mother father write contact phone မက်ဆေ့ချ် မိဘ အုပ်ထိန်းသူ စာပို့ ဆက်သွယ်",
  },
  { key: "leave", href: "/faculty/leave", words: "leave holiday sick day off absence medical ခွင့် နေမကောင်း ဆေးခွင့် နားရက်" },
  {
    key: "classes",
    href: "/faculty/classes",
    words: "class list students subject room အတန်း ဘာသာရပ် ကျောင်းသားစာရင်း အခန်း",
  },
  {
    key: "files",
    href: "/faculty/resources",
    words: "file note worksheet link lesson resource upload pdf သင်ထောက်ကူ မှတ်စု ဖိုင် လင့်ခ်",
  },
  {
    key: "exams",
    href: "/faculty/exams",
    words: "exam date duty invigilator question paper test စာမေးပွဲ ရက် တာဝန် မေးခွန်း အခန်းစောင့်",
  },
  {
    key: "announcement",
    href: "/faculty/announcements",
    words: "announcement notice news event meeting ကြေညာချက် သတင်း ပွဲ အစည်းအဝေး",
  },
  {
    key: "concern",
    href: "/faculty/messages",
    words: "worry concern safeguarding danger abuse safety bully စိုးရိမ် ဘေးကင်း အန္တရာယ် နှိပ်စက် အနိုင်ကျင့်",
  },
  { key: "profile", href: "/faculty/profile", words: "profile phone address my details correct ကိုယ်ရေး ဖုန်း လိပ်စာ" },
  { key: "password", href: "/faculty/settings", words: "password security sign in settings စကားဝှက် လုံခြုံ ဆက်တင်" },
  {
    key: "language",
    href: "/faculty/settings",
    words: "language english burmese myanmar settings ဘာသာစကား မြန်မာ အင်္ဂလိပ်",
  },
] as const;
