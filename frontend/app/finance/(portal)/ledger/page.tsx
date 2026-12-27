"use client";
import { Lock, Plus, Undo2 } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { LineRows, PlainSelect } from "@/components/finance/LineRows";
import { ReportView } from "@/components/finance/ReportView";
import { Button, Card, DataTable, FormModal, Loading, Modal, NumberInput, PagedTable, PageHead, refs, SearchBar, StatusBadge, Tabs } from "@/components/finance/ui";
import { useAction, useApi, useLookups } from "@/lib/finance/api";
import { today, useLang, type Both, type Ref, type Text } from "@/lib/finance/i18n";
import { DECIDERS, OFFICE } from "@/lib/finance/positions";
import { useUser } from "@/lib/finance/session";

type Entry = Approvable & { number: string; date: string; memo: string; source_type: string; reversed: boolean; lines: { id: number; account: Ref; debit: string; credit: string }[] };
type Period = { id: number; start: string; end: string; is_year_end: boolean; status: string; closed_by: Ref | null };
type Account = { id: number; code: string; name_en: string; name_my: string; type: string };
type JLine = { account: string; debit: string; credit: string };
const TYPES: Record<string, Text> = { asset: "ledger.asset", liability: "ledger.liability", equity: "ledger.equity", income: "ledger.income", expense: "common.expense" };

function CloseModal({ period, onClose }: { period: Period; onClose: () => void }) {
  const { t, pick, month } = useLang();
  const { run, busy } = useAction();
  const { data } = useApi<{ blocks: Both[] }>(`periods/${period.id}/check`);
  return (
    <Modal title={`${t("common.close")} ${month(period.start)}`} onClose={onClose} footer={<><Button look="outline" onClick={onClose}>{t("common.cancel")}</Button><Button icon={Lock} busy={busy} disabled={!data || !!data.blocks.length} onClick={async () => { if (await run(`periods/${period.id}/close`, {}, "ledger.periodClosed")) onClose(); }}>{t("ledger.closeTheMonth")}</Button></>}>
      {!data ? <Loading /> : data.blocks.length ? <><p className="font-semibold">{t("ledger.finishTheseFirst")}</p><ul className="list-disc space-y-1 ps-6">{data.blocks.map((b) => <li key={b.en}>{pick(b)}</li>)}</ul></>
        : <p>{t("ledger.everythingIsReadyAfterClosingNothing")}</p>}
    </Modal>
  );
}

export default function Ledger() {
  const { t, tx, pick, money, date, month, both } = useLang();
  const { can } = useUser();
  const { save, run, busy } = useAction();
  const look = useLookups();
  const [tab, setTab] = useState<"journal" | "trial" | "accounts" | "periods">("journal");
  const [q, setQ] = useState("");
  const [account, setAccount] = useState("");
  const [open, setOpen] = useState<Entry | null>(null);
  const [modal, setModal] = useState<"journal" | "account" | "year" | null>(null);
  const [closing, setClosing] = useState<Period | null>(null);
  const accounts = useApi<Account[]>(tab === "accounts" ? "accounts" : null).data;
  const periods = useApi<Period[]>(tab === "periods" ? "periods" : null).data;
  const next = periods?.find((p) => p.status === "open");
  const sum = (lines: JLine[], side: "debit" | "credit") => lines.reduce((a, l) => a + Number(l[side]), 0);
  return (
    <>
      <PageHead title={t("common.accountBook")} sub={t("ledger.forTheAccountantEveryPaymentBill")}>
        {tab === "journal" && can(OFFICE) && <Button icon={Plus} onClick={() => setModal("journal")}>{t("ledger.writeARecord")}</Button>}
        {tab === "accounts" && can(OFFICE) && <Button icon={Plus} onClick={() => setModal("account")}>{t("ledger.newAccount")}</Button>}
        {tab === "periods" && can(DECIDERS) && <Button icon={Plus} onClick={() => setModal("year")}>{t("ledger.addAYear")}</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ key: "journal", label: t("ledger.allRecords") }, { key: "periods", label: t("ledger.closeAMonth") }, { key: "trial", label: t("ledger.trialBalance") }, { key: "accounts", label: t("ledger.accountNames") }]} />
      {tab === "trial" ? <ReportView name="trial-balance" params={{ end: today() }} /> : (
        <Card>
          {tab === "journal" && (
            <>
              <div className="flex flex-wrap gap-2 border-b border-(--border) p-4">
                <SearchBar label={t("ledger.numberOrText")} value={q} onChange={setQ} />
                <select aria-label={t("ledger.account")} className="field w-auto max-w-full" value={account} onChange={(e) => setAccount(e.target.value)}><option value="">{t("ledger.everyAccount")}</option>{look.accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {pick(a)}</option>)}</select>
              </div>
              <PagedTable<Entry>
                path="journals" params={{ q, lines__account: account }} onRow={setOpen}
                columns={[
                  { label: t("ledger.whatHappened"), cell: (e) => <><button type="button" className="text-start font-bold underline-offset-4 hover:underline" onClick={() => setOpen(e)}>{e.memo}</button><small className="block text-(--text-secondary)">{e.number}</small></> },
                  { label: t("common.date"), cell: (e) => date(e.date) }, { label: t("common.amount"), end: true, cell: (e) => money(e.lines.reduce((a, l) => a + Number(l.debit), 0)) },
                  { label: t("common.status"), cell: (e) => e.source_type === "manual" ? <ApprovalCell item={e} what={e.memo} label={e.reversed ? "ledger.reversed" : undefined} /> : <StatusBadge status="posted" /> },
                ]}
              />
            </>
          )}
          {tab === "accounts" && (!accounts ? <Loading /> : <DataTable rows={accounts} columns={[{ label: t("ledger.code"), cell: (a) => <b>{a.code}</b> }, { label: t("common.name"), cell: (a) => both(a.name_en, a.name_my) }, { label: t("common.type"), cell: (a) => tx(TYPES[a.type]) }]} />)}
          {tab === "periods" && (!periods ? <Loading /> : (
            <DataTable rows={periods} columns={[
              { label: t("common.month"), cell: (p) => <><b>{month(p.start)}</b>{p.is_year_end && <small className="block text-(--text-secondary)">{t("ledger.lastMonthOfTheFiscalYear")}</small>}</> },
              { label: t("common.status"), cell: (p) => p.status === "closed" ? <StatusBadge status="closed" /> : <StatusBadge status="active" label={"ledger.open"} /> }, { label: t("ledger.closedBy"), cell: (p) => pick(p.closed_by) },
              { label: "", end: true, cell: (p) => p.id === next?.id && can(DECIDERS) && <Button small look="outline" icon={Lock} onClick={() => setClosing(p)}>{t("ledger.closeThisMonth")}</Button> },
            ]} />
          ))}
        </Card>
      )}
      {open && (
        <Modal wide title={open.number || t("ledger.manualEntry")} onClose={() => setOpen(null)} footer={can(DECIDERS) && open.source_type === "manual" && open.status === "posted" && !open.reversed && !open.approval.own && <Button look="outline" icon={Undo2} busy={busy} onClick={async () => { if (await run(`journals/${open.id}/reverse`, {}, "ledger.reversed2")) setOpen(null); }}>{t("ledger.reverse")}</Button>}>
          <p>{date(open.date)} · {open.memo}</p>
          <DataTable rows={open.lines} columns={[{ label: t("ledger.account"), cell: (l) => <><b>{l.account.code}</b> {pick(l.account)}</> }, { label: t("ledger.debit"), end: true, cell: (l) => Number(l.debit) > 0 && money(l.debit) }, { label: t("ledger.credit"), end: true, cell: (l) => Number(l.credit) > 0 && money(l.credit) }]} />
        </Modal>
      )}
      {closing && <CloseModal period={closing} onClose={() => setClosing(null)} />}
      {modal === "journal" && (
        <FormModal
          wide title={t("ledger.manualEntry")} initial={{ date: today(), lines: [{ account: "", debit: "", credit: "" }, { account: "", debit: "", credit: "" }] }} submit={"common.sendForApproval"} onClose={() => setModal(null)}
          fields={[{ name: "date", label: "common.date", type: "date", required: true, max: today() }, { name: "memo", label: "ledger.whatHappened", required: true }]}
          save={(v) => save("journals", { ...v, lines: (v.lines as JLine[]).filter((l) => l.account).map((l) => ({ account: l.account, debit: l.debit || 0, credit: l.credit || 0 })) }, "common.sentForApproval")}
        >
          {(v, set) => (
            <LineRows title={t("ledger.lines")} rows={v.lines as JLine[]} blank={{ account: "", debit: "", credit: "" }} onChange={(lines) => set({ lines })}
              foot={<span className={sum(v.lines, "debit") === sum(v.lines, "credit") ? "" : "text-(--error)"}>{t("ledger.debit")} {money(sum(v.lines, "debit"))} · {t("ledger.credit")} {money(sum(v.lines, "credit"))}</span>}>
              {(row, change) => <><PlainSelect label={t("ledger.account")} value={row.account} onChange={(a) => change({ account: a })} options={refs(look.accounts, pick)} /><label className="flex items-center gap-2"><span className="text-(--text-secondary)">{t("ledger.debit")}</span><NumberInput money value={row.debit} onChange={(debit) => change({ debit, credit: "" })} /></label><label className="flex items-center gap-2"><span className="text-(--text-secondary)">{t("ledger.credit")}</span><NumberInput money value={row.credit} onChange={(credit) => change({ credit, debit: "" })} /></label></>}
            </LineRows>
          )}
        </FormModal>
      )}
      {modal === "account" && <FormModal title={t("ledger.newAccount")} onClose={() => setModal(null)} save={(v) => save("accounts", v, "common.saved")} fields={[
        { name: "code", label: "ledger.code4Digits", required: true }, { name: "type", label: "common.type", type: "select", required: true, options: Object.entries(TYPES).map(([value, text]) => ({ value, label: tx(text) })) },
        { name: "name_my", label: "common.burmeseName", required: true }, { name: "name_en", label: "common.englishName", required: true },
      ]} />}
      {modal === "year" && <FormModal title={t("ledger.addAFiscalYear")} onClose={() => setModal(null)} save={(v) => save("periods", { start: `${v.start}-01` }, "ledger.n12MonthsAdded")} fields={[{ name: "start", label: "ledger.firstMonth", type: "month", required: true, full: true, hint: t("ledger.itMustFollowDirectlyAfterThe") }]} />}
    </>
  );
}
