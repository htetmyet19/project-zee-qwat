// The Faculty portal's sidebar: Home and the 13 Faculty components in four short groups, daily work first.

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
  { key: "attendance", href: "/faculty/attendance", icon: CalendarCheck, built: true, group: "daily" },
  { key: "timetable", href: "/faculty/timetable", icon: CalendarClock, built: true, group: "daily" },
  { key: "assignments", href: "/faculty/assignments", icon: ClipboardList, built: true, group: "daily" },
  { key: "marks", href: "/faculty/marks", icon: PenLine, built: true, group: "daily" },
  { key: "classes", href: "/faculty/classes", icon: Presentation, built: true, group: "students" },
  { key: "progress", href: "/faculty/progress", icon: TrendingUp, built: true, group: "students" },
  { key: "resources", href: "/faculty/resources", icon: BookOpen, built: true, group: "students" },
  { key: "exams", href: "/faculty/exams", icon: ClipboardCheck, built: true, group: "students" },
  { key: "announcements", href: "/faculty/announcements", icon: Bell, built: true, group: "school" },
  { key: "messages", href: "/faculty/messages", icon: MessageSquare, built: true, group: "school" },
  { key: "leave", href: "/faculty/leave", icon: Palmtree, built: true, group: "school" },
  { key: "profile", href: "/faculty/profile", icon: CircleUserRound, built: true, group: "me" },
  { key: "settings", href: "/faculty/settings", icon: Settings, built: true, group: "me" },
];
