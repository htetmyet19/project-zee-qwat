// The School Admin portal's sidebar, in display order. Sections with
// `built: false` render the Coming soon page from app/admin/[section].

import {
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Presentation,
  Settings,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";

import type { NavItem } from "@/lib/nav";

export const ADMIN_NAV: NavItem[] = [
  { key: "dashboard", href: "/admin", icon: LayoutDashboard, built: true },
  {
    key: "users",
    href: "/admin/users",
    icon: Users,
    built: true,
    subPages: [{ key: "auditLog", href: "/admin/audit-log" }],
  },
  { key: "admissions", href: "/admin/admissions", icon: UserPlus, built: false },
  {
    key: "students",
    href: "/admin/students",
    icon: GraduationCap,
    built: true,
    subPages: [{ key: "guardians", href: "/admin/students/guardians" }],
  },
  { key: "faculty", href: "/admin/faculty", icon: Presentation, built: false },
  { key: "academics", href: "/admin/academics", icon: BookOpen, built: true },
  { key: "attendance", href: "/admin/attendance", icon: CalendarCheck, built: false },
  { key: "timetable", href: "/admin/timetable", icon: CalendarClock, built: false },
  { key: "exams", href: "/admin/exams", icon: ClipboardCheck, built: false },
  { key: "finance", href: "/admin/finance", icon: Wallet, built: true },
  { key: "communication", href: "/admin/communication", icon: MessageSquare, built: false },
  { key: "reports", href: "/admin/reports", icon: ChartColumn, built: false },
  { key: "settings", href: "/admin/settings", icon: Settings, built: false },
  { key: "events", href: "/admin/events", icon: CalendarDays, built: false },
];
