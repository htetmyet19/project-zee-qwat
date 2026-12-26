"use client";
import type { Month } from "@/components/finance/TrendChart";
import { useApi, type MoneyAccount } from "@/lib/finance/api";
import { useLang, type Both } from "@/lib/finance/i18n";
import { OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

export type Summary = {
  today: string; collected: string; spent: string | null; outstanding: string; overdue: string; overdue_count: number; money: string;
  accounts: (Both & { kind: MoneyAccount["kind"]; balance: string })[]; trend: Month[]; to_verify: number; to_pay: number;
  over_budget: { budget: Both; category: Both; over: string }[];
  fees: { billed: string; paid: string }; budget: { planned: string; used: string } | null;
};
export type Waiting = { kind: string; id: number; page: string; title: Both; subject: Both; amount: string | null; percent: string | null; at: string; needs: string; by: Both | null; can_decide: boolean };

/** What needs doing now. The dashboard and the bell in the top bar show the same list. */
export function useTasks() {
  const { t, n, money, pick } = useLang();
  const user = useUser();
  const { data, error } = useApi<Summary>("dashboard");
  const waiting = useApi<Waiting[]>(user.can(OFFICE) ? "approvals" : null).data ?? [];
  const mine = waiting.filter((w) => w.can_decide);
  const tasks = !data ? [] : [
    { show: data.to_verify, to: "collection?tab=check", go: t("common.check"), text: t("tasks.bankOrWalletTransfersNeedChecking", { toVerify: n(data.to_verify) }) },
    { show: data.to_pay, to: "expenses?status=approved", go: t("tasks.pay"), text: t("tasks.approvedExpensesAreReadyToPay", { toPay: n(data.to_pay) }) },
    { show: data.overdue_count, to: "outstanding", go: t("tasks.see"), text: t("tasks.studentsAreLateWithTheirFees", { overdueCount: n(data.overdue_count) }) },
    ...data.over_budget.map((o) => ({ show: 1, to: "budgets", go: t("tasks.see"), text: t("tasks.moreThanTheBudget", { category: pick(o.category), overMoney: money(o.over) }) })),
  ].filter((i) => i.show);
  return { data, error, mine, others: waiting.length - mine.length, tasks };
}
