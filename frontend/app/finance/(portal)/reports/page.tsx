"use client";
import { ArrowLeftRight, BookOpen, Clock, HandCoins, type LucideIcon, PiggyBank, Scale, Wallet } from "lucide-react";
import { useState } from "react";
import { ReportView } from "@/components/finance/ReportView";
import { TrendChart } from "@/components/finance/TrendChart";
import { Card, FormInput, PageHead, refs, Tabs } from "@/components/finance/ui";
import { useApi, useLookups } from "@/lib/finance/api";
import { today, useLang, type Text } from "@/lib/finance/i18n";
import { span, type Span } from "@/lib/finance/period";
import { EVERYONE, OFFICE, type Position } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";
import type { Summary } from "@/components/finance/tasks";

type Need = "range" | "end" | "class";
const REPORTS: { key: string; label: Text; help: Text; icon: LucideIcon; needs: Need[]; roles: Position[] }[] = [
  { key: "collections", label: "common.feesReceived", help: "reports.howMuchCameInEachDay", icon: HandCoins, needs: ["range", "class"], roles: EVERYONE },
  { key: "outstanding", label: "common.whoStillOwes", help: "reports.eachStudentAndHowLate", icon: Clock, needs: ["class"], roles: EVERYONE },
  { key: "income", label: "reports.incomeAndSpending", help: "reports.didTheSchoolGainOrLose", icon: Scale, needs: ["range"], roles: OFFICE },
  { key: "cash-flow", label: "reports.moneyInAndOut", help: "reports.forCashBankAndWallet", icon: ArrowLeftRight, needs: ["range"], roles: OFFICE },
  { key: "payroll", label: "common.salaries", help: "reports.totalForEachMonth", icon: Wallet, needs: ["range"], roles: OFFICE },
  { key: "budget", label: "common.budget", help: "reports.plannedAndReallySpent", icon: PiggyBank, needs: ["range"], roles: OFFICE },
  { key: "trial-balance", label: "reports.trialBalance", help: "reports.doBothSidesOfTheBooks", icon: BookOpen, needs: ["end"], roles: OFFICE },
];

export default function Reports() {
  const { t, tx, pick, date } = useLang();
  const user = useUser();
  const look = useLookups();
  const [key, setKey] = useState("collections");
  const [start, setStart] = useState(`${today().slice(0, 8)}01`);
  const [end, setEnd] = useState(today());
  const [when, setWhen] = useState<Span>("month");
  const trend = useApi<Summary>("dashboard").data?.trend;
  const choose = (kind: Span) => {
    setWhen(kind);
    if (kind === "own") return;
    const [from, to] = span(kind);
    setStart(from); setEnd(to);
  };
  const [grade, setGrade] = useState("");
  const [branch, setBranch] = useState("");
  const report = REPORTS.find((r) => r.key === key)!;
  const has = (need: Need) => report.needs.includes(need);
  const params = { start: has("range") ? start : undefined, end: has("range") || has("end") ? end : undefined, grade: has("class") ? grade : undefined, branch: has("class") ? branch : undefined };
  // A trial balance only has an end date; give the server a start that is never later.
  if (has("end")) params.start = end;
  return (
    <>
      <div className="no-print">
        <PageHead title={t("reports.reports")} sub={t("reports.chooseWhatYouWantToKnow")} />
        <ul className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {REPORTS.filter((r) => user.can(r.roles)).map((r) => (
            <li key={r.key}>
              <button type="button" aria-pressed={r.key === key} onClick={() => setKey(r.key)} className={`flex h-full min-h-18 w-full items-center gap-3 rounded-(--card-radius) border-2 px-4 py-3 text-start ${r.key === key ? "border-(--brand-primary) bg-(--brand-accent)" : "border-(--border) bg-(--surface) hover:border-(--brand-primary)"}`}>
                <r.icon size={26} aria-hidden className="shrink-0 text-(--brand-primary)" /><span className="leading-snug"><b className="block">{tx(r.label)}</b><small className="text-(--text-secondary)">{tx(r.help)}</small></span>
              </button>
            </li>
          ))}
        </ul>
        {has("range") && <Tabs value={when} onChange={choose} items={[{ key: "month", label: t("common.thisMonth") }, { key: "last", label: t("common.lastMonth") }, { key: "year", label: t("common.thisYear") }, { key: "own", label: t("common.chooseDates") }]} />}
        <div className="mb-6 grid gap-4 empty:hidden sm:grid-cols-2 lg:grid-cols-4">
          {has("range") && when === "own" && <FormInput required type="date" label={t("common.from2")} value={start} max={end} onChange={((v: string) => v && setStart(v)) as never} />}
          {((has("range") && when === "own") || has("end")) && <FormInput required type="date" label={t("common.to")} value={end} onChange={((v: string) => v && setEnd(v)) as never} />}
          {has("class") && <FormInput required type="select" label={t("common.grade")} value={grade} onChange={setGrade as never} options={refs(look.grades, pick)} empty={t("common.everyGrade")} />}
          {has("class") && look.branches.length > 1 && <FormInput required type="select" label={t("common.branch")} value={branch} onChange={setBranch as never} options={refs(look.branches, pick)} empty={t("reports.everyBranch")} />}
        </div>
      </div>
      <p className="mb-3 hidden text-(length:--font-size-section) font-bold print:block">{pick(user.school?.name)}<small className="block font-normal">{has("range") ? `${date(start)} – ${date(end)}` : date(has("end") ? end : today())}</small></p>
      <ReportView key={key} name={key} params={params} title={tx(report.label)} />
      {trend && <div className="no-print mt-6"><Card pad title={t("reports.theLastSixMonths")}><TrendChart data={trend} /></Card></div>}
    </>
  );
}
