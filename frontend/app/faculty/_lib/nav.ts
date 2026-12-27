// The Faculty portal's sidebar: Home and the 13 Faculty components, daily work first.
// `built: false` shows "Soon": no module provides that data yet.

import {
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  House,
  MessageSquare,
  Palmtree,
  PenLine,
  Presentation,
  Settings,
  TrendingUp,
} from "lucide-react";

import type { NavItem } from "@/lib/nav";

export const FACULTY_NAV: NavItem[] = [
  { key: "home", href: "/faculty", icon: House, built: true },
  { key: "attendance", href: "/faculty/attendance", icon: CalendarCheck, built: true },
  { key: "timetable", href: "/faculty/timetable", icon: CalendarClock, built: false },
  { key: "assignments", href: "/faculty/assignments", icon: ClipboardList, built: true },
  { key: "marks", href: "/faculty/marks", icon: PenLine, built: true },
  { key: "classes", href: "/faculty/classes", icon: Presentation, built: true },
  { key: "progress", href: "/faculty/progress", icon: TrendingUp, built: true },
  { key: "resources", href: "/faculty/resources", icon: BookOpen, built: true },
  { key: "exams", href: "/faculty/exams", icon: ClipboardCheck, built: true },
  { key: "announcements", href: "/faculty/announcements", icon: Bell, built: false },
  { key: "messages", href: "/faculty/messages", icon: MessageSquare, built: false },
  { key: "leave", href: "/faculty/leave", icon: Palmtree, built: true },
  { key: "profile", href: "/faculty/profile", icon: CircleUserRound, built: true },
  { key: "settings", href: "/faculty/settings", icon: Settings, built: true },
];
