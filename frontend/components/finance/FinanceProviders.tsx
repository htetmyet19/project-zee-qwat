"use client";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/finance/ui";
import { FinanceSession } from "@/lib/finance/session";
import "@/app/finance/finance.css";

export function FinanceProviders({ children }: { children: ReactNode }) {
  return <ToastProvider><FinanceSession>{children}</FinanceSession></ToastProvider>;
}
