"use client";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { FinanceProviders } from "@/components/finance/FinanceProviders";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Button } from "@/components/finance/ui";
import { useLang } from "@/lib/finance/i18n";

export default function PrintLayout({ children }: { children: ReactNode }) {
  const { t } = useLang();
  return (
    <FinanceProviders>
      <div className="no-print flex items-center justify-center gap-3 p-4"><LanguageSwitch /><Button icon={Printer} onClick={() => window.print()}>{t("print.printOrSaveAsPdf")}</Button></div>
      <div className="overflow-x-auto print:overflow-visible">{children}</div>
    </FinanceProviders>
  );
}
