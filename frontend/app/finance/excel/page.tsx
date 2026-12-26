"use client";
import { BookOpen, CircleCheck, Download, FileSpreadsheet, FileUp, HandCoins, PiggyBank, Percent, ReceiptText, RotateCcw, ShoppingCart, Store, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, DataTable, ErrorNote, FormInput, PageHead, Tabs } from "@/components/ui";
import { ApiError, query, useAction } from "@/lib/api";
import { useLang, type Both, type Text } from "@/lib/i18n";
import { span, type Span } from "@/lib/period";
import { FINANCE_ROLES, OFFICE, useUser, type Role } from "@/lib/session";

type Item = { key: string; label: Text; icon: LucideIcon; roles: Role[]; dated?: boolean };
const LISTS: Item[] = [
  { key: "payments", label: ["Payments", "ငွေပေးချေမှုများ"], icon: HandCoins, roles: FINANCE_ROLES, dated: true },
  { key: "invoices", label: ["Bills", "ငွေတောင်းခံလွှာများ"], icon: ReceiptText, roles: FINANCE_ROLES, dated: true },
  { key: "expenses", label: ["Expenses", "စရိတ်များ"], icon: ShoppingCart, roles: FINANCE_ROLES, dated: true },
  { key: "payroll", label: ["Salaries by month", "လအလိုက် လစာ"], icon: Wallet, roles: OFFICE, dated: true },
  { key: "corrections", label: ["Refunds and mistakes", "ငွေပြန်အမ်း၊ အမှားပြင်"], icon: RotateCcw, roles: FINANCE_ROLES, dated: true },
  { key: "journals", label: ["Account book", "စာရင်းစာအုပ်"], icon: BookOpen, roles: OFFICE, dated: true },
  { key: "students", label: ["Students and what they owe", "ကျောင်းသားနှင့် ပေးရန်ကျန်ငွေ"], icon: Users, roles: FINANCE_ROLES },
  { key: "concessions", label: ["Discounts", "လျှော့ငွေများ"], icon: Percent, roles: OFFICE },
  { key: "salaries", label: ["Salary of each person", "တစ်ဦးချင်း လစာနှုန်း"], icon: Wallet, roles: OFFICE },
  { key: "budgets", label: ["Budget", "ဘတ်ဂျက်"], icon: PiggyBank, roles: OFFICE },
  { key: "suppliers", label: ["Shops and suppliers", "ဆိုင်နှင့် ပေးသွင်းသူများ"], icon: Store, roles: FINANCE_ROLES },
];
type Import = { key: string; label: Text; help: Text; icon: LucideIcon; see: string };
const IMPORTS: Import[] = [
  { key: "payments", label: ["Payments from families", "မိဘများ၏ ငွေပေးချေမှု"], help: ["Cash is recorded at once. A transfer still has to be checked by another person.", "ငွေသားကို ချက်ချင်း စာရင်းသွင်းပါမည်။ ငွေလွှဲကို အခြားသူတစ်ဦးက စစ်ဆေးရပါမည်။"], icon: HandCoins, see: "/finance/collection" },
  { key: "charges", label: ["Bills for students", "ကျောင်းသားများထံ တောင်းခံလွှာ"], help: ["Each row makes one bill, for example a trip or books.", "တစ်တန်းလျှင် တောင်းခံလွှာ တစ်စောင် ဖြစ်ပါမည်။ ဥပမာ - လေ့လာရေးခရီး၊ စာအုပ်ဖိုး။"], icon: ReceiptText, see: "/finance/billing" },
  { key: "salaries", label: ["Salary of each person", "တစ်ဦးချင်း လစာနှုန်း"], help: ["The form already holds today's salaries. Change only what is different.", "ပုံစံဖိုင်တွင် လက်ရှိလစာများ ပါပြီးသားဖြစ်သည်။ ပြောင်းလိုသည်ကိုသာ ပြင်ပါ။"], icon: Wallet, see: "/finance/payroll" },
  { key: "suppliers", label: ["Shops and suppliers", "ဆိုင်နှင့် ပေးသွင်းသူများ"], help: ["Names and phone numbers.", "အမည်နှင့် ဖုန်းနံပါတ်များ။"], icon: Store, see: "/finance/expenses" },
];

function GetData() {
  const { t, tx, lang } = useLang();
  const { can } = useUser();
  const [when, setWhen] = useState<Span>("month");
  const [[start, end], setDates] = useState(() => span("month"));
  const lists = LISTS.filter((l) => can(l.roles));
  const href = (only?: string) => `/api/finance/export${query({ only, start, end, lang })}`;
  const group = (dated: boolean) => (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {lists.filter((l) => !!l.dated === dated).map(({ key, label, icon: Icon }) => (
        <li key={key}><a href={href(key)} className="flex h-full min-h-16 items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 font-semibold hover:border-brand"><Icon size={24} aria-hidden className="shrink-0 text-brand" /><span className="flex-1">{tx(label)}</span><Download size={20} aria-hidden className="shrink-0 text-muted" /></a></li>
      ))}
    </ul>
  );
  return (
    <>
      <h2 className="mb-3 text-lg font-bold">{t("For which dates?", "ဘယ်ကာလအတွက်လဲ")}</h2>
      <Tabs value={when} onChange={(k) => { setWhen(k); if (k !== "own") setDates(span(k)); }} items={[{ key: "month", label: t("This month", "ဒီလ") }, { key: "last", label: t("Last month", "ပြီးခဲ့တဲ့လ") }, { key: "year", label: t("This year", "ဒီနှစ်") }, { key: "own", label: t("Choose dates", "ရက်ရွေးရန်") }]} />
      {when === "own" && (
        <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormInput required type="date" label={t("From", "မှ")} value={start} max={end} onChange={((v: string) => v && setDates([v, v > end ? v : end])) as never} />
          <FormInput required type="date" label={t("To", "အထိ")} value={end} min={start} onChange={((v: string) => v && setDates([v < start ? v : start, v])) as never} />
        </div>
      )}
      <a href={href()} className="mb-6 flex min-h-16 items-center gap-4 rounded-card bg-brand px-5 py-4 text-on-brand hover:bg-brand-hover">
        <FileSpreadsheet size={30} aria-hidden className="shrink-0" /><span className="flex-1"><b className="block text-lg">{t("Everything in one Excel file", "အားလုံးကို Excel ဖိုင်တစ်ခုတည်းဖြင့်")}</b>{t("One sheet for each list below", "အောက်ပါစာရင်း တစ်ခုလျှင် စာမျက်နှာတစ်ခု")}</span><Download size={24} aria-hidden className="shrink-0" />
      </a>
      <h2 className="mb-3 text-lg font-bold">{t("Or one list, for these dates", "သို့မဟုတ် ဒီကာလအတွက် စာရင်းတစ်ခု")}</h2>
      {group(true)}
      <h2 className="mt-6 mb-3 text-lg font-bold">{t("Lists as they are today", "ယနေ့ရှိ စာရင်းများ")}</h2>
      {group(false)}
    </>
  );
}

type Row = { row: number; state: "new" | "changed" | "same" | "error"; label: Both | null; amount: string | null; error: Both | null };
type Result = { saved: boolean; rows: Row[]; counts: Record<Row["state"], number> };
const STATES: Record<Row["state"], [string, ...Text]> = {
  new: ["text-success", "Will be added", "ထည့်ပါမည်"], changed: ["text-info", "Will be changed", "ပြင်ပါမည်"],
  same: ["text-muted", "Already here, skipped", "ရှိပြီးသား၊ ကျော်ပါမည်"], error: ["text-error", "Needs fixing", "ပြင်ရန်လိုသည်"],
};

const rowsEn = (count: number) => `${count} ${count === 1 ? "row" : "rows"}`;

function PutData() {
  const { t, tx, lang, pick, money, n } = useLang();
  const { save, busy } = useAction();
  const [kind, setKind] = useState<Import>(IMPORTS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reset = () => { setFile(null); setResult(null); setError(null); };
  async function send(chosen: File, preview: boolean) {
    setError(null);
    try { setResult(await save<Result>(`import/${kind.key}`, { file: chosen, preview })); } catch (e) { setResult(null); setError(e); }
  }
  async function choose(picked?: File) {
    if (!picked) return;
    reset();
    try {
      // Keep a copy, so that what is saved is exactly what was checked even if the file changes meanwhile.
      const copy = new File([await picked.arrayBuffer()], picked.name);
      setFile(copy);
      await send(copy, true);
    } catch {
      setError(new ApiError(0, { en: "The file could not be opened. Close it in Excel and choose it again.", my: "ဖိုင်ကို ဖွင့်၍မရပါ။ Excel တွင် ပိတ်ပြီး ပြန်ရွေးပါ။" }));
    }
  }
  const change = result ? result.counts.new + result.counts.changed : 0;
  const rows = result ? [...result.rows].sort((a, b) => Number(b.state === "error") - Number(a.state === "error")) : [];
  if (result?.saved) return (
    <Card pad>
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <CircleCheck size={56} aria-hidden className="text-success" />
        <h2 role="status" className="text-xl font-bold">{t(`${rowsEn(change)} saved`, `${n(change)} တန်း သိမ်းပြီးပါပြီ`)}</h2>
        {result.counts.same > 0 && <p className="text-muted">{t(`Already here and skipped: ${rowsEn(result.counts.same)}.`, `${n(result.counts.same)} တန်းက ရှိပြီးသားဖြစ်လို့ ကျော်ခဲ့ပါတယ်။`)}</p>}
        <div className="flex flex-wrap justify-center gap-3"><Link href={kind.see} className="inline-flex min-h-(--button-height) items-center rounded-btn bg-brand px-5 font-semibold text-on-brand hover:bg-brand-hover">{t("See the list", "စာရင်းကို ကြည့်ရန်")}</Link><Button look="outline" onClick={reset}>{t("Add another file", "နောက်ဖိုင် ထည့်ရန်")}</Button></div>
      </div>
    </Card>
  );
  const number = (i: number) => <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-highlight font-bold text-on-highlight">{n(i)}</span>;
  return (
    <div className="space-y-5">
      <Card pad>
        <h2 className="mb-4 flex items-center gap-3 text-lg font-bold">{number(1)}{t("What do you want to add?", "ဘာထည့်ချင်ပါသလဲ")}</h2>
        <div role="radiogroup" aria-label={t("What do you want to add?", "ဘာထည့်ချင်ပါသလဲ")} className="grid gap-3 sm:grid-cols-2">
          {IMPORTS.map((i) => <button key={i.key} type="button" role="radio" aria-checked={i === kind} disabled={busy} onClick={() => { setKind(i); reset(); }} className={`flex min-h-16 items-center gap-3 rounded-card border-2 px-4 py-3 text-start ${i === kind ? "border-brand bg-soft" : "border-line hover:border-brand"}`}><i.icon size={26} aria-hidden className="shrink-0 text-brand" /><span className="leading-snug"><b className="block">{tx(i.label)}</b><small className="text-muted">{tx(i.help)}</small></span></button>)}
        </div>
      </Card>
      <Card pad>
        <h2 className="mb-2 flex items-center gap-3 text-lg font-bold">{number(2)}{t("Get the form and fill it in", "ပုံစံဖိုင်ကို ယူပြီး ဖြည့်ပါ")}</h2>
        <p className="mb-4 text-muted">{t("Write one row for each item. Columns with * must be filled. The sheet “Lists” shows the names and numbers you can use.", "တစ်ခုလျှင် တစ်တန်း ရေးပါ။ * ပါသော ကော်လံကို မဖြစ်မနေ ဖြည့်ပါ။ “ရွေးရန်စာရင်း” စာမျက်နှာတွင် သုံးနိုင်သော အမည်နှင့် အမှတ်များ ပါသည်။")}</p>
        <a href={`/api/finance/import/${kind.key}${query({ lang })}`} className="inline-flex min-h-(--button-height) items-center gap-2 rounded-btn bg-soft px-5 font-semibold hover:brightness-95"><Download size={20} aria-hidden />{t("Get the Excel form", "Excel ပုံစံ ရယူရန်")}</a>
      </Card>
      <Card pad>
        <h2 className="mb-2 flex items-center gap-3 text-lg font-bold">{number(3)}{t("Choose your file", "သင့်ဖိုင်ကို ရွေးပါ")}</h2>
        <p className="mb-4 text-muted">{t("We check it first. Nothing is saved until you press Save.", "အရင်စစ်ပေးပါမည်။ “သိမ်းမည်” မနှိပ်မချင်း ဘာမှ မသိမ်းပါ။")}</p>
        <label className={`flex min-h-20 cursor-pointer items-center justify-center gap-3 rounded-card border-2 border-dashed border-brand px-4 text-center font-semibold focus-within:outline-3 focus-within:outline-brand hover:bg-hover ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <FileUp size={24} aria-hidden className="shrink-0 text-brand" /><span className="break-all">{busy ? t("Please wait…", "ခဏစောင့်ပါ…") : file ? <>{file.name}<small className="block text-muted">{t("Press to choose another file", "အခြားဖိုင် ရွေးရန် နှိပ်ပါ")}</small></> : t("Press here to choose the Excel file", "Excel ဖိုင်ရွေးရန် ဒီကို နှိပ်ပါ")}</span>
          <input type="file" accept=".xlsx,.csv" className="sr-only" disabled={busy} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        {!!error && <div className="mt-4"><ErrorNote error={error} /></div>}
      </Card>
      {result && file && (
        <Card title={t("Check before saving", "မသိမ်းခင် စစ်ပါ")}>
          <div className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 sm:px-6">
            <p role="status" className="min-w-60 flex-1 font-semibold">
              {result.counts.error ? <span className="text-error">{t(`${result.counts.error} ${result.counts.error === 1 ? "row needs" : "rows need"} fixing. Correct it in Excel, save, and choose the file again.`, `${n(result.counts.error)} တန်း ပြင်ရန်လိုပါတယ်။ Excel တွင် ပြင်၊ သိမ်းပြီး ဖိုင်ကို ပြန်ရွေးပါ။`)}</span>
                : change ? t(`Everything is fine. Ready to save: ${rowsEn(change)}.`, `အားလုံး မှန်ပါတယ်။ ${n(change)} တန်း အဆင်သင့်ဖြစ်ပါပြီ။`) : t("All of these rows are already here. There is nothing to save.", "ဒီအတန်းအားလုံး ရှိပြီးသားပါ။ သိမ်းရန် မလိုပါ။")}
            </p>
            {!result.counts.error && change > 0 && <Button busy={busy} onClick={() => send(file, false)}>{t(`Save ${rowsEn(change)}`, `${n(change)} တန်း သိမ်းမည်`)}</Button>}
          </div>
          <DataTable rows={rows} keyOf={(r) => r.row} columns={[
            { label: t("Row in Excel", "Excel အတန်း"), cell: (r) => <b>{n(r.row)}</b> }, { label: t("Name", "အမည်"), cell: (r) => pick(r.label) },
            { label: t("Amount", "ပမာဏ"), end: true, cell: (r) => r.amount && money(r.amount) },
            { label: t("Result", "ရလဒ်"), cell: (r) => <span className={`font-semibold ${STATES[r.state][0]}`}>{tx([STATES[r.state][1], STATES[r.state][2]])}{r.error && <small className="block font-normal text-ink">{pick(r.error)}</small>}</span> },
          ]} />
        </Card>
      )}
    </div>
  );
}

export default function Excel() {
  const { t } = useLang();
  const office = useUser().can(OFFICE);
  const [tab, setTab] = useState<"get" | "put">("get");
  return (
    <>
      <PageHead title={t("Excel files", "Excel ဖိုင်များ")} sub={office ? t("Take the school's records to Excel, or add many records from Excel at once.", "ကျောင်းစာရင်းများကို Excel ဖြင့် ယူနိုင်ပြီး Excel မှ အများအပြား တစ်ခါတည်း ထည့်နိုင်ပါတယ်။") : t("Take the school's records to Excel.", "ကျောင်းစာရင်းများကို Excel ဖြင့် ယူပါ။")} />
      {office && <Tabs value={tab} onChange={setTab} items={[{ key: "get", label: t("Get data", "ဒေတာ ယူရန်") }, { key: "put", label: t("Add data", "ဒေတာ ထည့်ရန်") }]} />}
      {tab === "get" ? <GetData /> : <PutData />}
    </>
  );
}
