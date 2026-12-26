"use client";
import { BookOpen, CircleCheck, Download, FileSpreadsheet, FileUp, HandCoins, PiggyBank, Percent, ReceiptText, RotateCcw, ShoppingCart, Store, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, DataTable, ErrorNote, FormInput, PageHead, Tabs } from "@/components/finance/ui";
import { FinanceError, useAction, url } from "@/lib/finance/api";
import { useLang, type Both, type Text } from "@/lib/finance/i18n";
import { span, type Span } from "@/lib/finance/period";
import { EVERYONE, OFFICE, type Position } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Item = { key: string; label: Text; icon: LucideIcon; roles: Position[]; dated?: boolean };
const LISTS: Item[] = [
  { key: "payments", label: "excel.payments", icon: HandCoins, roles: EVERYONE, dated: true },
  { key: "invoices", label: "common.bills", icon: ReceiptText, roles: EVERYONE, dated: true },
  { key: "expenses", label: "common.expenses", icon: ShoppingCart, roles: EVERYONE, dated: true },
  { key: "payroll", label: "excel.salariesByMonth", icon: Wallet, roles: OFFICE, dated: true },
  { key: "corrections", label: "common.refundsAndMistakes", icon: RotateCcw, roles: EVERYONE, dated: true },
  { key: "journals", label: "common.accountBook", icon: BookOpen, roles: OFFICE, dated: true },
  { key: "students", label: "excel.studentsAndWhatTheyOwe", icon: Users, roles: EVERYONE },
  { key: "concessions", label: "common.discounts", icon: Percent, roles: OFFICE },
  { key: "salaries", label: "common.salaryOfEachPerson", icon: Wallet, roles: OFFICE },
  { key: "budgets", label: "common.budget", icon: PiggyBank, roles: OFFICE },
  { key: "suppliers", label: "common.shopsAndSuppliers", icon: Store, roles: EVERYONE },
];
type Import = { key: string; label: Text; help: Text; icon: LucideIcon; see: string };
const IMPORTS: Import[] = [
  { key: "payments", label: "excel.paymentsFromFamilies", help: "excel.cashIsRecordedAtOnceA", icon: HandCoins, see: "/finance/collection" },
  { key: "charges", label: "excel.billsForStudents", help: "excel.eachRowMakesOneBillFor", icon: ReceiptText, see: "/finance/billing" },
  { key: "salaries", label: "common.salaryOfEachPerson", help: "excel.theFormAlreadyHoldsTodaysSalaries", icon: Wallet, see: "/finance/payroll" },
  { key: "suppliers", label: "common.shopsAndSuppliers", help: "excel.namesAndPhoneNumbers", icon: Store, see: "/finance/expenses" },
];

function GetData() {
  const { t, tx, lang } = useLang();
  const { can } = useUser();
  const [when, setWhen] = useState<Span>("month");
  const [[start, end], setDates] = useState(() => span("month"));
  const lists = LISTS.filter((l) => can(l.roles));
  const href = (only?: string) => url("export", { only, start, end, lang });
  const group = (dated: boolean) => (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {lists.filter((l) => !!l.dated === dated).map(({ key, label, icon: Icon }) => (
        <li key={key}><a href={href(key)} className="flex h-full min-h-16 items-center gap-3 rounded-(--card-radius) border border-(--border) bg-(--surface) px-4 py-3 font-semibold hover:border-(--brand-primary)"><Icon size={24} aria-hidden className="shrink-0 text-(--brand-primary)" /><span className="flex-1">{tx(label)}</span><Download size={20} aria-hidden className="shrink-0 text-(--text-secondary)" /></a></li>
      ))}
    </ul>
  );
  return (
    <>
      <h2 className="mb-3 text-(length:--font-size-section) font-bold">{t("excel.forWhichDates")}</h2>
      <Tabs value={when} onChange={(k) => { setWhen(k); if (k !== "own") setDates(span(k)); }} items={[{ key: "month", label: t("common.thisMonth") }, { key: "last", label: t("common.lastMonth") }, { key: "year", label: t("common.thisYear") }, { key: "own", label: t("common.chooseDates") }]} />
      {when === "own" && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormInput required type="date" label={t("common.from2")} value={start} max={end} onChange={((v: string) => v && setDates([v, v > end ? v : end])) as never} />
          <FormInput required type="date" label={t("common.to")} value={end} min={start} onChange={((v: string) => v && setDates([v < start ? v : start, v])) as never} />
        </div>
      )}
      <a href={href()} className="mb-6 flex min-h-16 items-center gap-4 rounded-(--card-radius) bg-(--brand-primary) px-6 py-4 text-(--on-primary) hover:bg-(--brand-hover)">
        <FileSpreadsheet size={30} aria-hidden className="shrink-0" /><span className="flex-1"><b className="block text-(length:--font-size-section)">{t("excel.everythingInOneExcelFile")}</b>{t("excel.oneSheetForEachListBelow")}</span><Download size={24} aria-hidden className="shrink-0" />
      </a>
      <h2 className="mb-3 text-(length:--font-size-section) font-bold">{t("excel.orOneListForTheseDates")}</h2>
      {group(true)}
      <h2 className="mt-6 mb-3 text-(length:--font-size-section) font-bold">{t("excel.listsAsTheyAreToday")}</h2>
      {group(false)}
    </>
  );
}

type Row = { row: number; state: "new" | "changed" | "same" | "error"; label: Both | null; amount: string | null; error: Both | null };
type Result = { saved: boolean; rows: Row[]; counts: Record<Row["state"], number> };
const STATES: Record<Row["state"], [string, Text]> = {
  new: ["text-(--success)", "excel.willBeAdded"], changed: ["text-(--info)", "excel.willBeChanged"],
  same: ["text-(--text-secondary)", "excel.alreadyHereSkipped"], error: ["text-(--error)", "excel.needsFixing"],
};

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
      setError(new FinanceError(0, "excel.theFileCouldNotBeOpened"));
    }
  }
  const change = result ? result.counts.new + result.counts.changed : 0;
  const rows = result ? [...result.rows].sort((a, b) => Number(b.state === "error") - Number(a.state === "error")) : [];
  if (result?.saved) return (
    <Card pad>
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <CircleCheck size={56} aria-hidden className="text-(--success)" />
        <h2 role="status" className="text-(length:--font-size-section) font-bold">{t("excel.rowsSaved", { change: n(change) })}</h2>
        {result.counts.same > 0 && <p className="text-(--text-secondary)">{t("excel.alreadyHereAndSkippedRows", { same: n(result.counts.same) })}</p>}
        <div className="flex flex-wrap justify-center gap-3"><Link href={kind.see} className="inline-flex min-h-(--button-height) items-center rounded-(--button-radius) bg-(--brand-primary) px-6 font-semibold text-(--on-primary) hover:bg-(--brand-hover)">{t("excel.seeTheList")}</Link><Button look="outline" onClick={reset}>{t("excel.addAnotherFile")}</Button></div>
      </div>
    </Card>
  );
  const number = (i: number) => <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-(--highlight) font-bold text-(--on-highlight)">{n(i)}</span>;
  return (
    <div className="space-y-6">
      <Card pad>
        <h2 className="mb-4 flex items-center gap-3 text-(length:--font-size-section) font-bold">{number(1)}{t("excel.whatDoYouWantToAdd")}</h2>
        <div role="radiogroup" aria-label={t("excel.whatDoYouWantToAdd")} className="grid gap-3 sm:grid-cols-2">
          {IMPORTS.map((i) => <button key={i.key} type="button" role="radio" aria-checked={i === kind} disabled={busy} onClick={() => { setKind(i); reset(); }} className={`flex min-h-16 items-center gap-3 rounded-(--card-radius) border-2 px-4 py-3 text-start ${i === kind ? "border-(--brand-primary) bg-(--brand-accent)" : "border-(--border) hover:border-(--brand-primary)"}`}><i.icon size={26} aria-hidden className="shrink-0 text-(--brand-primary)" /><span className="leading-snug"><b className="block">{tx(i.label)}</b><small className="text-(--text-secondary)">{tx(i.help)}</small></span></button>)}
        </div>
      </Card>
      <Card pad>
        <h2 className="mb-2 flex items-center gap-3 text-(length:--font-size-section) font-bold">{number(2)}{t("excel.getTheFormAndFillIt")}</h2>
        <p className="mb-4 text-(--text-secondary)">{t("excel.writeOneRowForEachItem")}</p>
        <a href={url(`import/${kind.key}`, { lang })} className="inline-flex min-h-(--button-height) items-center gap-2 rounded-(--button-radius) bg-(--brand-accent) px-6 font-semibold hover:brightness-95"><Download size={20} aria-hidden />{t("excel.getTheExcelForm")}</a>
      </Card>
      <Card pad>
        <h2 className="mb-2 flex items-center gap-3 text-(length:--font-size-section) font-bold">{number(3)}{t("excel.chooseYourFile")}</h2>
        <p className="mb-4 text-(--text-secondary)">{t("excel.weCheckItFirstNothingIs")}</p>
        <label className={`flex min-h-20 cursor-pointer items-center justify-center gap-3 rounded-(--card-radius) border-2 border-dashed border-(--brand-primary) px-4 text-center font-semibold focus-within:outline-3 focus-within:outline-(color:--brand-primary) hover:bg-(--hover-bg) ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <FileUp size={24} aria-hidden className="shrink-0 text-(--brand-primary)" /><span className="break-all">{busy ? t("excel.pleaseWait") : file ? <>{file.name}<small className="block text-(--text-secondary)">{t("excel.pressToChooseAnotherFile")}</small></> : t("excel.pressHereToChooseTheExcel")}</span>
          <input type="file" accept=".xlsx,.csv" className="sr-only" disabled={busy} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        {!!error && <div className="mt-4"><ErrorNote error={error} /></div>}
      </Card>
      {result && file && (
        <Card title={t("excel.checkBeforeSaving")}>
          <div className="flex flex-wrap items-center gap-4 border-b border-(--border) px-6 py-4">
            <p role="status" className="min-w-60 flex-1 font-semibold">
              {result.counts.error ? <span className="text-(--error)">{t("excel.rowsNeedFixingCorrectItIn", { error: n(result.counts.error) })}</span>
                : change ? t("excel.everythingIsFineReadyToSave", { change: n(change) }) : t("excel.allOfTheseRowsAreAlready")}
            </p>
            {!result.counts.error && change > 0 && <Button busy={busy} onClick={() => send(file, false)}>{t("excel.saveRows", { change: n(change) })}</Button>}
          </div>
          <DataTable rows={rows} keyOf={(r) => r.row} columns={[
            { label: t("excel.rowInExcel"), cell: (r) => <b>{n(r.row)}</b> }, { label: t("common.name"), cell: (r) => pick(r.label) },
            { label: t("common.amount"), end: true, cell: (r) => r.amount && money(r.amount) },
            { label: t("excel.result"), cell: (r) => <span className={`font-semibold ${STATES[r.state][0]}`}>{tx(STATES[r.state][1])}{r.error && <small className="block font-normal text-(--text-primary)">{pick(r.error)}</small>}</span> },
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
      <PageHead title={t("excel.excelFiles")} sub={office ? t("excel.takeTheSchoolsRecordsToExcel") : t("excel.takeTheSchoolsRecordsToExcel2")} />
      {office && <Tabs value={tab} onChange={setTab} items={[{ key: "get", label: t("excel.getData") }, { key: "put", label: t("excel.addData") }]} />}
      {tab === "get" ? <GetData /> : <PutData />}
    </>
  );
}
