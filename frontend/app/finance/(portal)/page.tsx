"use client";
import { ArrowRight, Calculator, CircleCheck, Clock, HandCoins, Landmark, type LucideIcon, Printer, Send, ShoppingCart, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ACCOUNT_ICONS } from "@/components/finance/accounts";
import { DecideButtons } from "@/components/finance/Approval";
import { MoneyCalendar } from "@/components/finance/MoneyCalendar";
import { Rings } from "@/components/finance/Rings";
import { useTasks, type Waiting } from "@/components/finance/tasks";
import { TrendChart } from "@/components/finance/TrendChart";
import { Card, DataTable, ErrorNote, LinkButton, Loading, PageHead, StatusBadge, StudentPicker } from "@/components/finance/ui";
import { Avatar } from "@/components/finance/ui/Avatar";
import { useApi, type Page } from "@/lib/finance/api";
import { useLang, type Text } from "@/lib/finance/i18n";
import { EVERYONE, OFFICE, type Position } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";
import type { Payment } from "./collection/page";

const JOBS: { to: string; icon: LucideIcon; title: Text; roles: Position[] }[] = [
  { to: "outstanding", icon: Clock, title: "dashboard.seeWhoStillOwes", roles: EVERYONE },
  { to: "billing?do=bill", icon: Send, title: "dashboard.sendBills", roles: OFFICE },
  { to: "expenses?do=new", icon: ShoppingCart, title: "dashboard.recordAnExpense", roles: EVERYONE },
  { to: "payroll", icon: Wallet, title: "dashboard.paySalaries", roles: OFFICE },
  { to: "collection?tab=list", icon: Printer, title: "dashboard.printAReceiptAgain", roles: ["cashier"] },
  { to: "reconciliation", icon: Calculator, title: "dashboard.countTheMoney", roles: EVERYONE },
];
const FEW = 4;

export default function Dashboard() {
  const { t, tx, n, money, date, month, pick, digits, both } = useLang();
  const user = useUser();
  const router = useRouter();
  const { data, error, mine, others, tasks } = useTasks();
  const latest = useApi<Page<Payment>>("payments", { page_size: 5 }).data?.results;
  const [all, setAll] = useState(false);
  const title = t("dashboard.dashboard");
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  const amount = (w: Waiting) => (w.amount !== null ? money(w.amount) : w.percent !== null ? `${digits(Number(w.percent))}%` : "");
  const share = (part: string, whole: string) => (Number(whole) ? Math.round((Number(part) / Number(whole)) * 100) : 0);
  const stats: { icon: LucideIcon; tint: string; label: string; value: string; note: string; to: string }[] = [
    { icon: HandCoins, tint: "bg-(--success-bg) text-(--success)", label: t("common.feesReceived"), value: money(data.collected), note: month(data.today), to: "collection?tab=list" },
    { icon: Users, tint: "bg-(--error-bg) text-(--error)", label: t("dashboard.familiesStillOwe"), value: money(data.outstanding), note: t("dashboard.studentsLate", { overdueCount: n(data.overdue_count) }), to: "outstanding" },
    ...(data.spent !== null ? [{ icon: ShoppingCart, tint: "bg-(--warning-bg) text-(--warning)", label: t("dashboard.moneySpent"), value: money(data.spent), note: month(data.today), to: "expenses" }] : []),
    { icon: Landmark, tint: "bg-(--info-bg) text-(--info)", label: t("dashboard.cashAndBank"), value: money(data.money), note: t("dashboard.now"), to: "reconciliation" },
  ];
  const paid = share(data.fees.paid, data.fees.billed), used = data.budget && share(data.budget.used, data.budget.planned);
  const shown = all ? mine : mine.slice(0, FEW);
  const row = "flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4";
  return (
    <>
      <PageHead title={title} sub={`${t("dashboard.hello", { name: user.name })} · ${date(data.today)}`}>
        <div className="w-80 max-w-full lg:hidden"><label htmlFor="find" className="sr-only">{t("dashboard.findAStudent")}</label><StudentPicker id="find" floating hint={t("dashboard.searchHint")} value={null} onChange={(s) => { if (s) router.push(`/finance/collection?student=${s.id}`); }} /></div>
      </PageHead>
      <ul className={`mb-6 grid gap-4 sm:grid-cols-2 ${stats.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        {stats.map(({ icon: Icon, tint, label, value, note, to }) => (
          <li key={label}><Link href={`/finance/${to}`} className="flex h-full items-center gap-3 rounded-(--card-radius) bg-(--surface) p-4 border transition duration-150 hover:bg-(--hover-bg)"><span className={`grid size-12 shrink-0 place-items-center rounded-full ${tint}`}><Icon size={24} aria-hidden /></span><span className="min-w-0 leading-snug"><span className="block text-(--text-secondary)">{label}</span><b className="num block text-(length:--font-size-section)">{value}</b><small className="text-(--text-secondary)">{note}</small></span></Link></li>
        ))}
      </ul>
      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ul className="grid grid-cols-2 gap-4 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none max-xl:order-last">
          {JOBS.filter((j) => user.can(j.roles)).map(({ to, icon: Icon, title: name }) => (
            <li key={to}><Link href={`/finance/${to}`} className="flex h-full min-h-32 flex-col items-center justify-center gap-2 rounded-(--card-radius) bg-(--surface) p-3 text-center leading-snug font-semibold border transition duration-150 hover:bg-(--hover-bg)"><span className="grid size-13 place-items-center rounded-full bg-(--brand-accent) text-(--brand-primary)"><Icon size={25} aria-hidden /></span>{tx(name)}</Link></li>
          ))}
        </ul>
        <section className="relative overflow-hidden rounded-(--card-radius) bg-(--brand-primary) p-6 text-(--on-primary)">
          <svg aria-hidden viewBox="0 0 120 120" className="absolute -end-11 -bottom-14 size-40" fill="none" strokeWidth="15"><circle cx="60" cy="60" r="50" stroke="var(--highlight)" /><circle cx="60" cy="60" r="29" stroke="var(--brand-hover)" /></svg>
          <h2 className="relative max-w-60 text-(length:--font-size-section) leading-snug font-bold">{t("dashboard.isAFamilyHereToPay")}</h2>
          <Link href="/finance/collection" className="relative mt-4 inline-flex min-h-(--button-height) items-center gap-2 rounded-(--button-radius) bg-(--surface) px-6 font-bold text-(--brand-primary) hover:brightness-95"><HandCoins size={20} aria-hidden />{t("common.takeAPayment")}</Link>
        </section>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <Card title={data.spent !== null ? t("dashboard.moneyInAndOutLastSix") : t("dashboard.feesReceivedLastSixMonths")}><div className="px-6 pb-6"><TrendChart data={data.trend} /></div></Card>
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
          <Card title={t("dashboard.latestPayments")} action={<Link href="/finance/collection?tab=list" className="flex min-h-(--button-height) items-center gap-1 rounded-(--button-radius) px-2 font-semibold text-(--brand-primary) hover:bg-(--hover-bg)">{t("dashboard.seeAll")}<ArrowRight size={17} aria-hidden /></Link>}>
            {!latest ? <Loading /> : (
              <DataTable
                rows={latest}
                columns={[
                  { label: t("common.student"), cell: (p) => { const name = both(p.student.name_en, p.student.name_my); return <div className="flex items-center gap-3"><Avatar name={name} /><span><b>{name}</b><small className="block text-(--text-secondary)">{pick(p.student.grade)} · {p.student.code}</small></span></div>; } },
                  { label: t("common.date"), cell: (p) => date(p.date) }, { label: t("common.amount"), end: true, cell: (p) => <b>{money(p.amount)}</b> },
                  { label: t("common.status"), cell: (p) => <StatusBadge status={p.status} /> },
                ]}
              />
            )}
          </Card>
        </div>
        <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <MoneyCalendar today={data.today} />
          <Card title={t("dashboard.howFarAreWe")}>
            <Rings items={[
              { label: t("dashboard.feesPaid"), note: t("dashboard.ofAllBills"), percent: paid, text: `${digits(paid)}%`, color: "var(--chart-1)" },
              ...(used === null ? [] : [{ label: t("dashboard.budgetUsed"), note: t("dashboard.ofThisYearsPlan"), percent: used, text: `${digits(used)}%`, color: "var(--chart-2)" }]),
            ]} />
          </Card>
          <Card title={t("dashboard.whereTheMoneyIs")}>
            <ul className="pb-3">{data.accounts.map((a) => { const Icon = ACCOUNT_ICONS[a.kind]; return <li key={a.en} className="flex items-center gap-3 px-6 py-2"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-(--brand-accent) text-(--brand-primary)"><Icon size={20} aria-hidden /></span><span className="flex-1 leading-snug">{pick(a)}<b className="num block">{money(a.balance)}</b></span></li>; })}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
