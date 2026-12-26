import type { ReactNode } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { FinanceSession } from "@/lib/session";

export default function FinanceLayout({ children }: { children: ReactNode }) {
  return <FinanceSession><DashboardLayout>{children}</DashboardLayout></FinanceSession>;
}
