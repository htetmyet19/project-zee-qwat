"use client";
import { Calculator, Link2, Unlink, Upload } from "lucide-react";
import { useState } from "react";
import { ACCOUNT_ICONS } from "@/components/finance/accounts";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { Button, Card, ErrorNote, Facts, FormInput, Loading, Modal, PagedTable, PageHead, Tabs } from "@/components/finance/ui";
import { FinanceError, useAction, useApi, useLookups, type MoneyAccount } from "@/lib/finance/api";
import { today, useLang, type Ref } from "@/lib/finance/i18n";
import { OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Closing = Approvable & { account: Ref; date: string; counted: string; expected: string; difference: string; note: string };
type Line = { id: number; account: Ref; date: string; text: string; amount: string; matched: { number: string; memo: string; date: string } | null };
type Expected = { expected: number; last: string | null; unmatched_book: number; unmatched_statement: number };
type Candidate = { id: number; number: string; date: string; memo: string };

function CloseModal({ account, onClose }: { account: MoneyAccount; onClose: () => void }) {
  const { t, n, money, date, pick } = useLang();
  const { save, busy } = useAction();
  const [when, setWhen] = useState(today());
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { data } = useApi<Expected>("reconciliations/expected", { account: account.id, date: when });
  const cash = account.kind === "cash";
  const gap = data && counted !== "" ? Number(counted) - Number(data.expected) : null;
  const fields = error instanceof FinanceError ? error.fields : {};
  async function go() {
    setError(null);
    setAsked(true);
    if (counted === "" || (!!gap && !note.trim())) return;
    try {
      await save("reconciliations", { account: account.id, date: when, counted, note }, "common.sentForApproval");
      onClose();
    } catch (e) { setError(e); }
  }
  return (
    <Modal title={pick(account)} onClose={onClose} footer={<><Button look="outline" onClick={onClose}>{t("common.cancel")}</Button><Button busy={busy} onClick={go}>{t("common.sendForApproval")}</Button></>}>
      <FormInput required type="date" max={today()} label={cash ? t("reconciliation.countedOn") : t("reconciliation.statementDate")} value={when} onChange={setWhen as never} error={fields.date} />
      {!data ? <Loading /> : (
        <Facts items={[
          [t("reconciliation.thereShouldBe"), money(data.expected)], [t("reconciliation.lastChecked"), data.last ? date(data.last) : "—"],
          ...(cash ? [] : [[t("reconciliation.bankLinesWithoutAMatch"), n(data.unmatched_statement)] as [string, string], [t("reconciliation.schoolRecordsWithoutAMatch"), n(data.unmatched_book)] as [string, string]]),
        ]} />
      )}
      <FormInput required type="money" label={cash ? t("reconciliation.cashYouCountedKs") : t("reconciliation.closingBalanceOnTheStatementKs")} value={counted} onChange={setCounted as never} error={fields.counted ?? (asked && counted === "" ? "ui.fillInThisField" : undefined)} />
      {gap !== null && (gap === 0
        ? <p className="rounded-(--button-radius) bg-(--success-bg) px-3 py-2 font-semibold text-(--success)">{t("reconciliation.correctTheAmountsAreTheSame")}</p>
        : <p className="rounded-(--button-radius) bg-(--warning-bg) px-3 py-2 font-semibold text-(--warning)">{gap > 0 ? t("reconciliation.moreThanThereShouldBe", { gapMoney: money(gap) }) : t("reconciliation.lessThanThereShouldBe", { gapMoney: money(-gap) })}</p>)}
      {!!gap && <FormInput required type="textarea" label={t("reconciliation.whyIsItDifferent")} value={note} onChange={setNote as never} error={asked && !note.trim() ? "ui.fillInThisField" : undefined} />}
      <p className="text-(--text-secondary)">{t("reconciliation.afterApprovalPaymentsOnOrBefore")}</p>
      <ErrorNote error={error} />
    </Modal>
  );
}

function MatchModal({ line, onClose }: { line: Line; onClose: () => void }) {
  const { t, money, date } = useLang();
  const { run, busy } = useAction();
  const { data } = useApi<Candidate[]>(`statement/${line.id}/candidates`);
  return (
    <Modal title={t("reconciliation.whichSchoolRecordIsThis")} onClose={onClose}>
      <p><b>{line.text}</b> · {date(line.date)} · <b className="num">{money(line.amount)}</b></p>
      {!data ? <Loading /> : !data.length ? <p className="text-(--text-secondary)">{t("reconciliation.noEntryHasThisAmountWithin")}</p> : (
        <ul className="divide-y divide-(--border)">
          {data.map((c) => <li key={c.id} className="flex items-center gap-3 py-2"><span className="flex-1"><b>{c.number}</b> {c.memo}<small className="block text-(--text-secondary)">{date(c.date)}</small></span><Button small busy={busy} icon={Link2} onClick={async () => { if (await run(`statement/${line.id}/match`, { journal_line: c.id }, "reconciliation.matched")) onClose(); }}>{t("reconciliation.match")}</Button></li>)}
        </ul>
      )}
    </Modal>
  );
}

export default function Reconciliation() {
  const { t, n, money, date, pick } = useLang();
  const { can } = useUser();
  const { save, run, busy } = useAction();
  const look = useLookups();
  const office = can(OFFICE);
  const [tab, setTab] = useState<"close" | "statement">("close");
  const [closing, setClosing] = useState<MoneyAccount | null>(null);
  const [matching, setMatching] = useState<Line | null>(null);
  const [account, setAccount] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [file, setFile] = useState<File>();
  const [uploading, setUploading] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<{ added: number; repeated: number; matched: number } | null>(null);
  const accounts = look.money_accounts.filter((a) => office || a.kind === "cash");
  const banks = look.money_accounts.filter((a) => a.kind !== "cash");
  async function upload() {
    setError(null);
    setAsked(true);
    if (!account || !file) return;
    try { setResult(await save("statement/upload", { account, file })); } catch (e) { setError(e); }
  }
  return (
    <>
      <PageHead title={t("reconciliation.countTheMoney")} sub={t("reconciliation.makeSureTheRealMoneyIs")}>
        {tab === "statement" && <Button icon={Upload} onClick={() => { setResult(null); setFile(undefined); setError(null); setAsked(false); setUploading(true); }}>{t("reconciliation.addABankFile")}</Button>}
      </PageHead>
      {office && <Tabs value={tab} onChange={setTab} items={[{ key: "close", label: t("reconciliation.count") }, { key: "statement", label: t("reconciliation.compareWithTheBank") }]} />}
      {tab === "close" ? (
        <>
          <ul className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => {
              const Icon = ACCOUNT_ICONS[a.kind];
              return (
                <li key={a.id} className="flex flex-col gap-4 rounded-(--card-radius) border border-(--border) bg-(--surface) p-6">
                  <div className="flex items-center gap-3"><span className="grid size-(--button-height) shrink-0 place-items-center rounded-(--button-radius) bg-(--brand-accent) text-(--brand-primary)"><Icon size={24} aria-hidden /></span><span><b className="block text-(length:--font-size-section)">{pick(a)}</b><small className="text-(--text-secondary)">{a.kind === "cash" ? t("reconciliation.countTheNotesInTheDrawer") : t("reconciliation.lookAtTheBalanceOnThe")}</small></span></div>
                  <Button className="mt-auto" icon={Calculator} aria-label={`${a.kind === "cash" ? t("reconciliation.count") : t("common.check")} ${pick(a)}`} onClick={() => setClosing(a)}>{a.kind === "cash" ? t("reconciliation.countTheCash") : t("reconciliation.checkTheBalance")}</Button>
                </li>
              );
            })}
          </ul>
          <Card title={t("reconciliation.earlierCounts")}>
            <PagedTable<Closing>
              path="reconciliations"
              columns={[
                { label: t("reconciliation.account"), cell: (c) => <><b>{pick(c.account)}</b><small className="block text-(--text-secondary)">{date(c.date)}</small></> },
                { label: t("reconciliation.inTheSystem"), end: true, cell: (c) => money(c.expected) }, { label: t("reconciliation.counted"), end: true, cell: (c) => money(c.counted) },
                { label: t("reconciliation.difference"), end: true, cell: (c) => <span className={Number(c.difference) ? "font-bold text-(--error)" : "font-semibold text-(--success)"}>{Number(c.difference) ? money(c.difference) : t("reconciliation.none")}</span> },
                { label: t("common.status"), cell: (c) => <><ApprovalCell item={c} what={<><b>{pick(c.account)} · {date(c.date)}</b><br />{t("reconciliation.counted")} {money(c.counted)}{Number(c.difference) !== 0 && <> · {t("reconciliation.difference")} {money(c.difference)}</>}</>} />{c.note && <small className="block text-(--text-secondary)">{c.note}</small>}</> },
              ]}
            />
          </Card>
        </>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-4 border-b border-(--border) p-4">
            <select aria-label={t("reconciliation.account")} className="field w-auto" value={account} onChange={(e) => setAccount(e.target.value)}><option value="">{t("reconciliation.everyAccount")}</option>{banks.map((a) => <option key={a.id} value={a.id}>{pick(a)}</option>)}</select>
            <FormInput type="check" label={t("reconciliation.onlyShowLinesWithoutAMatch")} value={onlyOpen} onChange={setOnlyOpen as never} />
          </div>
          <PagedTable<Line>
            path="statement" params={{ account, open: onlyOpen ? 1 : "" }} empty={t("reconciliation.nothingToCompareAddABank")}
            columns={[
              { label: t("common.date"), cell: (l) => date(l.date) }, { label: t("reconciliation.inTheBankFile"), cell: (l) => <>{l.text}<small className="block text-(--text-secondary)">{pick(l.account)}</small></> },
              { label: t("common.amount"), end: true, cell: (l) => <b>{money(l.amount)}</b> }, { label: t("reconciliation.schoolRecord"), cell: (l) => l.matched ? <>{l.matched.number}<small className="block text-(--text-secondary)">{l.matched.memo}</small></> : "—" },
              { label: "", end: true, cell: (l) => l.matched ? <Button small look="outline" icon={Unlink} busy={busy} onClick={() => run(`statement/${l.id}/match`, {}, "reconciliation.matchRemoved")}>{t("reconciliation.undo")}</Button> : <Button small icon={Link2} onClick={() => setMatching(l)}>{t("reconciliation.match")}</Button> },
            ]}
          />
        </Card>
      )}
      {closing && <CloseModal account={closing} onClose={() => setClosing(null)} />}
      {matching && <MatchModal line={matching} onClose={() => setMatching(null)} />}
      {uploading && (
        <Modal title={t("reconciliation.addABankFile")} onClose={() => setUploading(false)} footer={result ? <Button onClick={() => setUploading(false)}>{t("common.done")}</Button> : <Button busy={busy} onClick={upload}>{t("reconciliation.add")}</Button>}>
          {result ? <Facts items={[[t("reconciliation.newLines"), n(result.added)], [t("reconciliation.alreadyImported"), n(result.repeated)], [t("reconciliation.matchedByItself"), n(result.matched)]]} /> : (
            <>
              <FormInput required type="select" label={t("reconciliation.account")} error={asked && !account ? "ui.fillInThisField" : undefined} value={account} onChange={setAccount as never} options={banks.map((a) => ({ value: a.id, label: pick(a) }))} />
              <div><label className="mb-1 block font-semibold" htmlFor="statement-file">{t("reconciliation.excelOrCsvFile")}</label><input id="statement-file" type="file" accept=".csv,.xlsx" aria-invalid={asked && !file} aria-describedby={asked && !file ? "statement-file-note" : undefined} className="field" onChange={(e) => setFile(e.target.files?.[0])} />{asked && !file && <p id="statement-file-note" className="mt-1 font-medium text-(--error)">{t("ui.fillInThisField")}</p>}</div>
              <p className="text-(--text-secondary)">{t("reconciliation.theFirstRowMustHaveDate")}</p>
              <ErrorNote error={error} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
