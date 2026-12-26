"use client";
import type { Month } from "@/components/finance/TrendChart";
import { useApi, type MoneyAccount } from "@/lib/api";
import { useLang, type Both } from "@/lib/i18n";
import { OFFICE, useUser } from "@/lib/session";

export type Summary = {
  today: string; collected: string; spent: string | null; outstanding: string; overdue: string; overdue_count: number; money: string;
  accounts: (Both & { kind: MoneyAccount["kind"]; balance: string })[]; trend: Month[]; to_verify: number; to_pay: number;
  over_budget: { budget: Both; category: Both; over: string }[];
  fees: { billed: string; paid: string }; budget: { planned: string; used: string } | null;
};
export type Waiting = { kind: string; id: number; page: string; title: Both; subject: Both; amount: string | null; percent: string | null; at: string; needs: string; by: Both | null; can_decide: boolean };

/** What needs doing now. The dashboard and the bell in the top bar show the same list. */
export function useTasks() {
  const { t, n, money } = useLang();
  const user = useUser();
  const { data, error } = useApi<Summary>("dashboard");
  const waiting = useApi<Waiting[]>(user.can(OFFICE) ? "approvals" : null).data ?? [];
  const mine = waiting.filter((w) => w.can_decide);
  const tasks = !data ? [] : [
    { show: data.to_verify, to: "collection?tab=check", go: t("Check", "စစ်ရန်"), text: t(`${data.to_verify} bank or wallet transfers need checking`, `စစ်ဆေးရန် ငွေလွှဲ ${n(data.to_verify)} ခု ရှိပါတယ်`) },
    { show: data.to_pay, to: "expenses?status=approved", go: t("Pay", "ပေးရန်"), text: t(`${data.to_pay} approved expenses are ready to pay`, `ခွင့်ပြုပြီး စရိတ် ${n(data.to_pay)} ခု ပေးရန် ရှိပါတယ်`) },
    { show: data.overdue_count, to: "outstanding", go: t("See", "ကြည့်ရန်"), text: t(`${data.overdue_count} students are late with their fees`, `ကျောင်းသား ${n(data.overdue_count)} ဦး ကြေးပေးရန် ရက်လွန်နေပါတယ်`) },
    ...data.over_budget.map((o) => ({ show: 1, to: "budgets", go: t("See", "ကြည့်ရန်"), text: t(`${o.category.en}: ${money(o.over)} more than the budget`, `${o.category.my} - ဘတ်ဂျက်ထက် ${money(o.over)} ပိုသုံးထား`) })),
  ].filter((i) => i.show);
  return { data, error, mine, others: waiting.length - mine.length, tasks };
}
