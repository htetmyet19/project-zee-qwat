// Sidebars for the portals other teams are building. Each starts with just
// its home page; the team extends its list as it adds pages.

import {
  BookOpen,
  Calculator,
  ChartColumn,
  Clock,
  FileSpreadsheet,
  HandCoins,
  House,
  LayoutDashboard,
  Percent,
  PiggyBank,
  ReceiptText,
  RotateCcw,
  Settings,
  ShoppingCart,
  Tags,
  UserRound,
  Wallet,
} from "lucide-react";

import type { NavItem } from "@/lib/nav";

export type PlaceholderPortal = "finance" | "faculty" | "students" | "parents";

export const PORTAL_NAV: Record<PlaceholderPortal, NavItem[]> = {
  finance: [
    { key: "dashboard", href: "/finance", icon: LayoutDashboard, built: true },
    { key: "collection", href: "/finance/collection", icon: HandCoins, built: true },
    { key: "outstanding", href: "/finance/outstanding", icon: Clock, built: true },
    { key: "billing", href: "/finance/billing", icon: ReceiptText, built: true },
    { key: "concessions", href: "/finance/concessions", icon: Percent, built: true },
    { key: "refunds", href: "/finance/refunds", icon: RotateCcw, built: true },
    { key: "feePrices", href: "/finance/fees", icon: Tags, built: true },
    { key: "expenses", href: "/finance/expenses", icon: ShoppingCart, built: true },
    { key: "payroll", href: "/finance/payroll", icon: Wallet, built: true },
    { key: "budgets", href: "/finance/budgets", icon: PiggyBank, built: true },
    { key: "reconciliation", href: "/finance/reconciliation", icon: Calculator, built: true },
    { key: "reports", href: "/finance/reports", icon: ChartColumn, built: true },
    { key: "excel", href: "/finance/excel", icon: FileSpreadsheet, built: true },
    { key: "ledger", href: "/finance/ledger", icon: BookOpen, built: true },
    { key: "settings", href: "/finance/settings", icon: Settings, built: true },
    { key: "profile", href: "/finance/profile", icon: UserRound, built: true },
  ],
  faculty: [{ key: "home", href: "/faculty", icon: House, built: true }],
  students: [{ key: "home", href: "/students", icon: House, built: true }],
  parents: [{ key: "home", href: "/parents", icon: House, built: true }],
};
