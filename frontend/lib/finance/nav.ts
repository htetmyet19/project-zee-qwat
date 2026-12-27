// Sidebar of the Finance portal. `built: false` shows a "Soon" tag: these pages
// need the student and staff records of the Admin module first.

import {
  BookOpen,
  Calculator,
  ChartColumn,
  Clock,
  FileSpreadsheet,
  HandCoins,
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

export const FINANCE_NAV: NavItem[] = [
  { key: "dashboard", href: "/finance", icon: LayoutDashboard, built: true },
  { key: "expenses", href: "/finance/expenses", icon: ShoppingCart, built: true },
  { key: "budgets", href: "/finance/budgets", icon: PiggyBank, built: true },
  { key: "reconciliation", href: "/finance/reconciliation", icon: Calculator, built: true },
  { key: "reports", href: "/finance/reports", icon: ChartColumn, built: true },
  { key: "ledger", href: "/finance/ledger", icon: BookOpen, built: true },
  { key: "settings", href: "/finance/settings", icon: Settings, built: true },
  { key: "profile", href: "/finance/profile", icon: UserRound, built: true },
  { key: "collection", href: "/finance/collection", icon: HandCoins, built: false },
  { key: "outstanding", href: "/finance/outstanding", icon: Clock, built: false },
  { key: "billing", href: "/finance/billing", icon: ReceiptText, built: false },
  { key: "concessions", href: "/finance/concessions", icon: Percent, built: false },
  { key: "refunds", href: "/finance/refunds", icon: RotateCcw, built: false },
  { key: "feePrices", href: "/finance/fees", icon: Tags, built: false },
  { key: "excel", href: "/finance/excel", icon: FileSpreadsheet, built: false },
  { key: "payroll", href: "/finance/payroll", icon: Wallet, built: false },
];
