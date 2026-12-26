"use client";
import { ArrowRight, Calculator, CircleCheck, Clock, HandCoins, Landmark, type LucideIcon, Printer, Send, ShoppingCart, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ACCOUNT_ICONS } from "@/components/finance/accounts";
import { DecideButtons } from "@/components/finance/Approval";
import { MoneyCalendar } from "@/components/finance/MoneyCalendar";
import { Rings } from "@/components/finance/Rings";
import { useTasks, type Waiting } from "@/components/finance/tasks";
import { TrendChart } from "@/components/finance/TrendChart";
import { Card, DataTable, ErrorNote, LinkButton, Loading, PageHead, StatusBadge } from "@/components/ui";
import { Avatar } from "@/components/ui/Avatar";
import { useApi, type Page } from "@/lib/api";
import { useLang, type Text } from "@/lib/i18n";
import { FINANCE_ROLES, OFFICE, useUser, type Role } from "@/lib/session";
import type { Payment } from "./collection/page";

const JOBS: { to: string; icon: LucideIcon; title: Text; roles: Role[] }[] = [
  { to: "outstanding", icon: Clock, title: ["See who still owes", "ပေးရန်ကျန်သူ ကြည့်ရန်"], roles: FINANCE_ROLES },
  { to: "billing?do=bill", icon: Send, title: ["Send bills", "ငွေတောင်းခံလွှာ ပို့ရန်"], roles: OFFICE },
  { to: "expenses?do=new", icon: ShoppingCart, title: ["Record an expense", "စရိတ် တင်ရန်"], roles: FINANCE_ROLES },
  { to: "payroll", icon: Wallet, title: ["Pay salaries", "လစာ ပေးရန်"], roles: OFFICE },
  { to: "collection?tab=list", icon: Printer, title: ["Print a receipt again", "ပြေစာ ပြန်ထုတ်ရန်"], roles: ["cashier"] },
  { to: "reconciliation", icon: Calculator, title: ["Count the money", "ငွေရေတွက်ရန်"], roles: FINANCE_ROLES },
];
const FEW = 4;

export default function Dashboard() {
  const { t, tx, n, money, date, month, pick, digits } = useLang();
  const user = useUser();
  const { data, error, mine, others, tasks } = useTasks();
  const latest = useApi<Page<Payment>>("payments", { page_size: 5 }).data?.results;
  const [all, setAll] = useState(false);
  const title = t("Dashboard", "ပင်မစာမျက်နှာ");
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  const amount = (w: Waiting) => (w.amount !== null ? money(w.amount) : w.percent !== null ? `${digits(Number(w.percent))}%` : "");
  const share = (part: string, whole: string) => (Number(whole) ? Math.round((Number(part) / Number(whole)) * 100) : 0);
  const stats: { icon: LucideIcon; tint: string; label: string; value: string; note: string; to: string }[] = [
    { icon: HandCoins, tint: "bg-success-bg text-success", label: t("Fees received", "ရရှိသော ကြေးငွေ"), value: money(data.collected), note: month(data.today), to: "collection?tab=list" },
    { icon: Users, tint: "bg-error-bg text-error", label: t("Families still owe", "မိဘများ ပေးရန်ကျန်"), value: money(data.outstanding), note: t(`${data.overdue_count} students late`, `ကျောင်းသား ${n(data.overdue_count)} ဦး ရက်လွန်`), to: "outstanding" },
    ...(data.spent !== null ? [{ icon: ShoppingCart, tint: "bg-warning-bg text-warning", label: t("Money spent", "သုံးထားသောငွေ"), value: money(data.spent), note: month(data.today), to: "expenses" }] : []),
    { icon: Landmark, tint: "bg-info-bg text-info", label: t("Cash and bank", "လက်ထဲနှင့် ဘဏ်ထဲရှိငွေ"), value: money(data.money), note: t("Now", "ယခု"), to: "reconciliation" },
  ];
  const paid = share(data.fees.paid, data.fees.billed), used = data.budget && share(data.budget.used, data.budget.planned);
  const shown = all ? mine : mine.slice(0, FEW);
  const row = "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6";
  return (
    <>
      <PageHead title={title} sub={`${t(`Hello, ${user.name.en}`, `မင်္ဂလာပါ ${user.name.my}`)} · ${date(data.today)}`} />
      <ul className={`mb-5 grid gap-4 sm:grid-cols-2 ${stats.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        {stats.map(({ icon: Icon, tint, label, value, note, to }) => (
          <li key={label}><Link href={`/finance/${to}`} className="flex h-full items-center gap-3 rounded-card bg-surface p-3.5 shadow-card transition duration-150 hover:bg-hover"><span className={`grid size-12 shrink-0 place-items-center rounded-full ${tint}`}><Icon size={24} aria-hidden /></span><span className="min-w-0 leading-snug"><span className="block text-muted">{label}</span><b className="num block text-lg">{value}</b><small className="text-muted">{note}</small></span></Link></li>
        ))}
      </ul>
      <div className="mb-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ul className="grid grid-cols-2 gap-4 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none max-xl:order-last">
          {JOBS.filter((j) => user.can(j.roles)).map(({ to, icon: Icon, title: name }) => (
            <li key={to}><Link href={`/finance/${to}`} className="flex h-full min-h-32 flex-col items-center justify-center gap-2.5 rounded-card bg-surface p-3 text-center leading-snug font-semibold shadow-card transition duration-150 hover:bg-hover"><span className="grid size-13 place-items-center rounded-full bg-soft text-brand"><Icon size={25} aria-hidden /></span>{tx(name)}</Link></li>
          ))}
        </ul>
        <section className="on-brand-area relative overflow-hidden rounded-card bg-brand p-5 text-on-brand">
          <svg aria-hidden viewBox="0 0 120 120" className="absolute -end-11 -bottom-14 size-40" fill="none" strokeWidth="15"><circle cx="60" cy="60" r="50" stroke="var(--accent)" /><circle cx="60" cy="60" r="29" stroke="var(--brand-accent)" /></svg>
          <h2 className="relative max-w-60 text-lg leading-snug font-bold">{t("Is a family here to pay?", "မိဘ ငွေလာပေးနေပါသလား")}</h2>
          <Link href="/finance/collection" className="relative mt-4 inline-flex min-h-(--button-height) items-center gap-2 rounded-btn bg-surface px-5 font-bold text-brand hover:brightness-95"><HandCoins size={20} aria-hidden />{t("Take a payment", "ငွေလက်ခံရန်")}</Link>
        </section>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card title={data.spent !== null ? t("Money in and out, last six months", "ပြီးခဲ့သည့် ခြောက်လ ဝင်ငွေ/ထွက်ငွေ") : t("Fees received, last six months", "ပြီးခဲ့သည့် ခြောက်လ ရရှိငွေ")}><div className="px-5 pb-5 sm:px-6"><TrendChart data={data.trend} /></div></Card>
          <div id="waiting" className="scroll-mt-28">
            <Card title={t("Waiting for you", "သင်လုပ်ရန် စောင့်နေသည်များ")}>
              {mine.length + tasks.length === 0 && <p className="flex items-center gap-3 px-6 pb-6 font-semibold text-success"><CircleCheck size={24} aria-hidden />{t("Nothing is waiting. All done!", "စောင့်နေတာ မရှိပါ။ အားလုံး ပြီးပါပြီ။")}</p>}
              <ul className="divide-y divide-line border-t border-line empty:hidden">
                {tasks.map((i) => <li key={i.text} className={row}><b className="min-w-52 flex-1">{i.text}</b><LinkButton small look="secondary" href={`/finance/${i.to}`}>{i.go}<ArrowRight size={17} aria-hidden /></LinkButton></li>)}
                {shown.map((w) => (
                  <li key={w.kind + w.id} className={row}>
                    <p className="min-w-52 flex-1"><b>{pick(w.title)}{amount(w) && ` · ${amount(w)}`}</b><small className="block text-muted">{pick(w.subject)}{w.by && ` · ${t("asked by", "တောင်းဆိုသူ")} ${pick(w.by)}`} · <Link href={`/finance/${w.page}`} className="font-semibold text-brand underline underline-offset-4">{t("See details", "အသေးစိတ်")}</Link></small></p>
                    <DecideButtons kind={w.kind} id={w.id} what={<><b>{pick(w.title)}{amount(w) && ` · ${amount(w)}`}</b><br />{pick(w.subject)}</>} />
                  </li>
                ))}
              </ul>
              {mine.length > FEW && <button type="button" onClick={() => setAll(!all)} className="min-h-(--button-height) w-full border-t border-line px-6 font-semibold text-brand hover:bg-hover">{all ? t("Show fewer", "လျှော့ပြရန်") : t(`Show ${mine.length - FEW} more`, `နောက်ထပ် ${n(mine.length - FEW)} ခု ပြရန်`)}</button>}
              {others > 0 && <p className="border-t border-line px-6 py-3 text-muted">{t(`${others} more ${others === 1 ? "request is" : "requests are"} waiting for another person to decide.`, `နောက်ထပ် ${n(others)} ခုကို အခြားသူ ဆုံးဖြတ်ရပါမည်။`)}</p>}
            </Card>
          </div>
          <Card title={t("Latest payments", "နောက်ဆုံး ပေးချေမှုများ")} action={<Link href="/finance/collection?tab=list" className="flex min-h-(--button-height) items-center gap-1 rounded-btn px-2 font-semibold text-brand hover:bg-hover">{t("See all", "အားလုံး")}<ArrowRight size={17} aria-hidden /></Link>}>
            {!latest ? <Loading /> : (
              <DataTable
                rows={latest}
                columns={[
                  { label: t("Student", "ကျောင်းသား"), cell: (p) => { const name = t(p.student.name_en, p.student.name_my); return <div className="flex items-center gap-3"><Avatar name={name} /><span><b>{name}</b><small className="block text-muted">{pick(p.student.grade)} · {p.student.code}</small></span></div>; } },
                  { label: t("Date", "ရက်စွဲ"), cell: (p) => date(p.date) }, { label: t("Amount", "ပမာဏ"), end: true, cell: (p) => <b>{money(p.amount)}</b> },
                  { label: t("Status", "အခြေအနေ"), cell: (p) => <StatusBadge status={p.status} /> },
                ]}
              />
            )}
          </Card>
        </div>
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-1">
          <MoneyCalendar today={data.today} />
          <Card title={t("How far are we?", "ဘယ်လောက် ပြီးပြီလဲ")}>
            <Rings items={[
              { label: t("Fees paid", "ရရှိပြီး ကြေးငွေ"), note: t("of all bills", "တောင်းခံထားသမျှအနက်"), percent: paid, text: `${digits(paid)}%`, color: "var(--chart-1, var(--brand-primary))" },
              ...(used === null ? [] : [{ label: t("Budget used", "သုံးပြီး ဘတ်ဂျက်"), note: t("of this year's plan", "ဒီနှစ် လျာထားငွေအနက်"), percent: used, text: `${digits(used)}%`, color: "var(--chart-2, var(--info))" }]),
            ]} />
          </Card>
          <Card title={t("Where the money is", "ငွေ ဘယ်မှာရှိလဲ")}>
            <ul className="pb-3">{data.accounts.map((a) => { const Icon = ACCOUNT_ICONS[a.kind]; return <li key={a.en} className="flex items-center gap-3 px-5 py-2"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-soft text-brand"><Icon size={20} aria-hidden /></span><span className="flex-1 leading-snug">{pick(a)}<b className="num block">{money(a.balance)}</b></span></li>; })}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
