"use client";

// The admin dashboard's Finance card: how many approvals the admin can decide
// (and how many need an admin), read from Finance's GET approvals/. It links
// to /admin/finance, which opens on the Approvals tab. Finance returns at most
// 50 rows of each kind, so a kind at the cap shows the number with a "+".

import { Wallet } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { StatCard } from "@/components/StatCard";
import { countWaiting, financeSetupState } from "@/lib/finance-oversight";
import { useFinanceApprovals } from "@/services/finance-oversight";

export function FinanceApprovalsCard() {
  const t = useTranslations("admin.dashboard.financeCard");
  const format = useFormatter();
  const approvals = useFinanceApprovals();
  const setup = financeSetupState(approvals);

  let value: string | undefined;
  let note: string | undefined;
  if (setup === "ready" && approvals.data) {
    const { total, needYou, capped } = countWaiting(approvals.data);
    value = `${format.number(total)}${capped ? "+" : ""}`;
    note = needYou > 0 ? t("needYou", { count: needYou }) : undefined;
  } else if (setup === "not-set-up") {
    value = "—";
    note = t("notSetUp");
  } else if (setup === "forbidden" || setup === "error") {
    value = "—";
    note = t("loadError");
  }
  // "loading" and "signed-out" keep `value` undefined: on a 401,
  // app/providers.tsx is already redirecting to /login, so show loading.

  return (
    <Link
      href="/admin/finance"
      className="group block rounded-(--card-radius) outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <StatCard
        label={t("label")}
        value={value}
        note={note}
        icon={Wallet}
        className="h-full transition-colors group-hover:border-(--brand-primary)"
      />
    </Link>
  );
}
