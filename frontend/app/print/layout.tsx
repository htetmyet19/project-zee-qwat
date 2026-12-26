"use client";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { LanguageSwitch } from "@/components/layout/LanguageSwitch";
import { Button } from "@/components/ui";
import { useLang } from "@/lib/i18n";
import { FinanceSession } from "@/lib/session";

export default function PrintLayout({ children }: { children: ReactNode }) {
  const { t } = useLang();
  return (
    <FinanceSession>
      <div className="no-print flex items-center justify-center gap-3 p-4"><LanguageSwitch /><Button icon={Printer} onClick={() => window.print()}>{t("Print or save as PDF", "ပုံနှိပ်ရန် သို့မဟုတ် PDF သိမ်းရန်")}</Button></div>
      <div className="overflow-x-auto print:overflow-visible">{children}</div>
    </FinanceSession>
  );
}
