"use client";
// What Finance puts in the shared top bar: a search for students and a bell with the work that waits.
import { useRouter } from "next/navigation";
import { useTasks } from "@/components/finance/tasks";
import { StudentPicker } from "@/components/finance/ui";
import { NotificationsMenu } from "@/components/layout/NotificationsMenu";
import { useLang } from "@/lib/finance/i18n";
import { FinanceSession } from "@/lib/finance/session";

/** Finds a student on any page and opens the payment page for that student. */
export function FinanceSearch() {
  const { t } = useLang();
  const router = useRouter();
  return (
    <div role="search" className="hidden w-72 lg:block">
      <label htmlFor="header-find" className="sr-only">{t("dashboard.findAStudent")}</label>
      <StudentPicker id="header-find" floating hint={t("dashboard.findAStudent")} value={null} onChange={(s) => { if (s) router.push(`/finance/collection?student=${s.id}`); }} />
    </div>
  );
}

export function FinanceBell() {
  return <FinanceSession fallback={<NotificationsMenu />}><Bell /></FinanceSession>;
}

function Bell() {
  const { pick, money, digits } = useLang();
  const { tasks, mine } = useTasks();
  const size = (w: (typeof mine)[number]) => (w.amount !== null ? ` · ${money(w.amount)}` : w.percent !== null ? ` · ${digits(Number(w.percent))}%` : "");
  return (
    <NotificationsMenu
      items={[
        ...tasks.map((i) => ({ key: i.text, text: i.text, href: `/finance/${i.to}` })),
        ...mine.map((w) => ({ key: w.kind + w.id, text: pick(w.title) + size(w), detail: pick(w.subject), href: `/finance/${w.page}` })),
      ]}
    />
  );
}
