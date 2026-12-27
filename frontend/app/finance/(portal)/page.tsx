"use client";
import { ArrowRight, Calculator, ChartColumn, CircleCheck, Landmark, type LucideIcon, PiggyBank, ShoppingCart, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ACCOUNT_ICONS } from "@/components/finance/accounts";
import { DecideButtons } from "@/components/finance/Approval";
import { Rings } from "@/components/finance/Rings";
import { useTasks, type Waiting } from "@/components/finance/tasks";
import { TrendChart } from "@/components/finance/TrendChart";
import { Card, ErrorNote, LinkButton, Loading, PageHead } from "@/components/finance/ui";
import { useLang, type Text } from "@/lib/finance/i18n";
import { EVERYONE, OFFICE, type Position } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

const JOBS: { to: string; icon: LucideIcon; title: Text; roles: Position[] }[] = [
  { to: "expenses?do=new", icon: ShoppingCart, title: "dashboard.recordAnExpense", roles: EVERYONE },
  { to: "reconciliation", icon: Calculator, title: "dashboard.countTheMoney", roles: EVERYONE },
  { to: "budgets", icon: PiggyBank, title: "common.budget", roles: OFFICE },
  { to: "reports", icon: ChartColumn, title: "reports.reports", roles: OFFICE },
];
const FEW = 4;

export default function Dashboard() {
  const { t, tx, n, money, date, month, pick, digits } = useLang();
  const user = useUser();
  const { data, error, mine, others, tasks } = useTasks();
  const [all, setAll] = useState(false);
  const title = t("dashboard.dashboard");
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  const amount = (w: Waiting) => (w.amount !== null ? money(w.amount) : "");
  const share = (part: string, whole: string) => (Number(whole) ? Math.round((Number(part) / Number(whole)) * 100) : 0);
  const stats: { icon: LucideIcon; tint: string; label: string; value: string; note: string; to: string }[] = [
    ...(data.spent !== null ? [{ icon: ShoppingCart, tint: "bg-(--warning-bg) text-(--warning)", label: t("dashboard.moneySpent"), value: money(data.spent), note: month(data.today), to: "expenses" }] : []),
    { icon: Landmark, tint: "bg-(--info-bg) text-(--info)", label: t("dashboard.cashAndBank"), value: money(data.money), note: t("dashboard.now"), to: "reconciliation" },
    { icon: Wallet, tint: "bg-(--success-bg) text-(--success)", label: t("expenses.readyToPay"), value: n(data.to_pay), note: t("dashboard.now"), to: "expenses?status=approved" },
  ];
  const used = data.budget && share(data.budget.used, data.budget.planned);
  const shown = all ? mine : mine.slice(0, FEW);
  const row = "flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4";
  return (
    <>
      <PageHead title={title} sub={`${t("dashboard.hello", { name: user.name })} · ${date(data.today)}`} />
      <ul className={`mb-6 grid gap-4 ${stats.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {stats.map(({ icon: Icon, tint, label, value, note, to }) => (
          <li key={label}><Link href={`/finance/${to}`} className="flex h-full items-center gap-3 rounded-(--card-radius) bg-(--surface) p-4 border transition duration-150 hover:bg-(--hover-bg)"><span className={`grid size-12 shrink-0 place-items-center rounded-full ${tint}`}><Icon size={24} aria-hidden /></span><span className="min-w-0 leading-snug"><span className="block text-(--text-secondary)">{label}</span><b className="num block text-(length:--font-size-section)">{value}</b><small className="text-(--text-secondary)">{note}</small></span></Link></li>
        ))}
      </ul>
      <ul className="mb-6 grid grid-cols-2 gap-4 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
        {JOBS.filter((j) => user.can(j.roles)).map(({ to, icon: Icon, title: name }) => (
          <li key={to}><Link href={`/finance/${to}`} className="flex h-full min-h-32 flex-col items-center justify-center gap-2 rounded-(--card-radius) bg-(--surface) p-3 text-center leading-snug font-semibold border transition duration-150 hover:bg-(--hover-bg)"><span className="grid size-13 place-items-center rounded-full bg-(--brand-accent) text-(--brand-primary)"><Icon size={25} aria-hidden /></span>{tx(name)}</Link></li>
        ))}
      </ul>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {data.trend.length > 0 && <Card title={t("dashboard.moneyInAndOutLastSix")}><div className="px-6 pb-6"><TrendChart data={data.trend} /></div></Card>}
          <div id="waiting" className="scroll-mt-28">
            <Card title={t("dashboard.waitingForYou")}>
              {mine.length + tasks.length === 0 && <p className="flex items-center gap-3 px-6 pb-6 font-semibold text-(--success)"><CircleCheck size={24} aria-hidden />{t("dashboard.nothingIsWaitingAllDone")}</p>}
              <ul className="divide-y divide-(--border) border-t border-(--border) empty:hidden">
                {tasks.map((i) => <li key={i.text} className={row}><b className="min-w-52 flex-1">{i.text}</b><LinkButton small look="secondary" href={`/finance/${i.to}`}>{i.go}<ArrowRight size={17} aria-hidden /></LinkButton></li>)}
                {shown.map((w) => (
                  <li key={w.kind + w.id} className={row}>
                    <p className="min-w-52 flex-1"><b>{pick(w.title)}{amount(w) && ` · ${amount(w)}`}</b><small className="block text-(--text-secondary)">{pick(w.subject)}{w.by && ` · ${t("dashboard.askedBy")} ${pick(w.by)}`} · <Link href={`/finance/${w.page}`} className="font-semibold text-(--brand-primary) underline underline-offset-4">{t("dashboard.seeDetails")}</Link></small></p>
                    <DecideButtons kind={w.kind} id={w.id} what={<><b>{pick(w.title)}{amount(w) && ` · ${amount(w)}`}</b><br />{pick(w.subject)}</>} />
                  </li>
                ))}
              </ul>
              {mine.length > FEW && <button type="button" onClick={() => setAll(!all)} className="min-h-(--button-height) w-full border-t border-(--border) px-6 font-semibold text-(--brand-primary) hover:bg-(--hover-bg)">{all ? t("dashboard.showFewer") : t("dashboard.showMore", { mine: n(mine.length - FEW) })}</button>}
              {others > 0 && <p className="border-t border-(--border) px-6 py-3 text-(--text-secondary)">{t("dashboard.moreRequestsAreWaitingForAnother", { others: n(others) })}</p>}
            </Card>
          </div>
        </div>
        <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          {used !== null && (
            <Card title={t("dashboard.howFarAreWe")}>
              <Rings items={[{ label: t("dashboard.budgetUsed"), note: t("dashboard.ofThisYearsPlan"), percent: used, text: `${digits(used)}%`, color: "var(--chart-2)" }]} />
            </Card>
          )}
          <Card title={t("dashboard.whereTheMoneyIs")}>
            <ul className="pb-3">{data.accounts.map((a) => { const Icon = ACCOUNT_ICONS[a.kind]; return <li key={a.en} className="flex items-center gap-3 px-6 py-2"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-(--brand-accent) text-(--brand-primary)"><Icon size={20} aria-hidden /></span><span className="flex-1 leading-snug">{pick(a)}<b className="num block">{money(a.balance)}</b></span></li>; })}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
