import { CalendarCheck, CalendarClock, ClipboardCheck, House, Mail, Megaphone, UserRound, Wallet } from "lucide-react";

import type { NavItem } from "@/lib/nav";

/** Kept short on purpose: everything a high school student needs, nothing else. */
export const STUDENT_NAV: NavItem[] = [
  { key: "home", href: "/students", icon: House, built: true },
  { key: "timetable", href: "/students/timetable", icon: CalendarClock, built: true },
  { key: "attendance", href: "/students/attendance", icon: CalendarCheck, built: true },
  { key: "examsResults", href: "/students/exams", icon: ClipboardCheck, built: true },
  { key: "fees", href: "/students/fees", icon: Wallet, built: true },
  { key: "requests", href: "/students/requests", icon: Mail, built: true },
  { key: "notices", href: "/students/notices", icon: Megaphone, built: true },
  { key: "details", href: "/students/details", icon: UserRound, built: true },
];
