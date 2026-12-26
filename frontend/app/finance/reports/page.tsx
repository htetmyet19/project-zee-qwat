"use client";
import { ArrowLeftRight, BookOpen, Clock, HandCoins, type LucideIcon, PiggyBank, Scale, Wallet } from "lucide-react";
import { useState } from "react";
import { ReportView } from "@/components/finance/ReportView";
import { TrendChart } from "@/components/finance/TrendChart";
import { Card, FormInput, PageHead, refs, Tabs } from "@/components/ui";
import { useApi, useLookups } from "@/lib/api";
import { today, useLang, type Text } from "@/lib/i18n";
import { span, type Span } from "@/lib/period";
import { FINANCE_ROLES, OFFICE, useUser, type Role } from "@/lib/session";
import type { Summary } from "@/components/finance/tasks";

type Need = "range" | "end" | "class";
const REPORTS: { key: string; label: Text; help: Text; icon: LucideIcon; needs: Need[]; roles: Role[] }[] = [
  { key: "collections", label: ["Fees received", "ရရှိသော ကြေးငွေ"], help: ["How much came in each day", "တစ်နေ့ချင်း ရရှိသောငွေ"], icon: HandCoins, needs: ["range", "class"], roles: FINANCE_ROLES },
  { key: "outstanding", label: ["Who still owes", "ပေးရန်ကျန်သူများ"], help: ["Each student and how late", "ကျောင်းသားအလိုက် နောက်ကျရက်"], icon: Clock, needs: ["class"], roles: FINANCE_ROLES },
  { key: "income", label: ["Income and spending", "ဝင်ငွေနှင့် အသုံးစရိတ်"], help: ["Did the school gain or lose?", "အမြတ်လား၊ အရှုံးလား"], icon: Scale, needs: ["range"], roles: OFFICE },
  { key: "cash-flow", label: ["Money in and out", "ငွေဝင် ငွေထွက်"], help: ["For cash, bank and wallet", "ငွေသား၊ ဘဏ်၊ ဝေါလက်အလိုက်"], icon: ArrowLeftRight, needs: ["range"], roles: OFFICE },
  { key: "payroll", label: ["Salaries", "ဝန်ထမ်းလစာ"], help: ["Total for each month", "လအလိုက် စုစုပေါင်း"], icon: Wallet, needs: ["range"], roles: OFFICE },
  { key: "budget", label: ["Budget", "ဘတ်ဂျက်"], help: ["Planned and really spent", "လျာထားငွေနှင့် အမှန်သုံးငွေ"], icon: PiggyBank, needs: ["range"], roles: OFFICE },
  { key: "trial-balance", label: ["Trial balance", "အစမ်းလက်ကျန်စာရင်း"], help: ["Do both sides of the books match?", "စာရင်းနှစ်ဖက် ညီမညီ"], icon: BookOpen, needs: ["end"], roles: OFFICE },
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
        <PageHead title={t("Reports", "အစီရင်ခံစာများ")} sub={t("Choose what you want to know. You can print it or open it in Excel.", "သိချင်တာကို ရွေးပါ။ ပုံနှိပ်နိုင်ပြီး Excel ဖြင့်လည်း ဖွင့်နိုင်ပါတယ်။")} />
        <ul className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {REPORTS.filter((r) => user.can(r.roles)).map((r) => (
            <li key={r.key}>
              <button type="button" aria-pressed={r.key === key} onClick={() => setKey(r.key)} className={`flex h-full min-h-18 w-full items-center gap-3 rounded-card border-2 px-4 py-3 text-start ${r.key === key ? "border-brand bg-soft" : "border-line bg-surface hover:border-brand"}`}>
                <r.icon size={26} aria-hidden className="shrink-0 text-brand" /><span className="leading-snug"><b className="block">{tx(r.label)}</b><small className="text-muted">{tx(r.help)}</small></span>
              </button>
            </li>
          ))}
        </ul>
        {has("range") && <Tabs value={when} onChange={choose} items={[{ key: "month", label: t("This month", "ဒီလ") }, { key: "last", label: t("Last month", "ပြီးခဲ့တဲ့လ") }, { key: "year", label: t("This year", "ဒီနှစ်") }, { key: "own", label: t("Choose dates", "ရက်ရွေးရန်") }]} />}
        <div className="mb-5 grid gap-4 empty:hidden sm:grid-cols-2 lg:grid-cols-4">
          {has("range") && when === "own" && <FormInput required type="date" label={t("From", "မှ")} value={start} max={end} onChange={((v: string) => v && setStart(v)) as never} />}
          {((has("range") && when === "own") || has("end")) && <FormInput required type="date" label={t("To", "အထိ")} value={end} onChange={((v: string) => v && setEnd(v)) as never} />}
          {has("class") && <FormInput required type="select" label={t("Grade", "အတန်း")} value={grade} onChange={setGrade as never} options={refs(look.grades, pick)} empty={t("Every grade", "အတန်းအားလုံး")} />}
          {has("class") && look.branches.length > 1 && <FormInput required type="select" label={t("Branch", "ကျောင်းခွဲ")} value={branch} onChange={setBranch as never} options={refs(look.branches, pick)} empty={t("Every branch", "ကျောင်းခွဲအားလုံး")} />}
        </div>
      </div>
      <p className="mb-3 hidden text-lg font-bold print:block">{pick(user.school?.name)}<small className="block font-normal">{has("range") ? `${date(start)} – ${date(end)}` : date(has("end") ? end : today())}</small></p>
      <ReportView key={key} name={key} params={params} title={tx(report.label)} />
      {trend && <div className="no-print mt-6"><Card pad title={t("The last six months", "ပြီးခဲ့သည့် ခြောက်လ")}><TrendChart data={trend} /></Card></div>}
    </>
  );
}
