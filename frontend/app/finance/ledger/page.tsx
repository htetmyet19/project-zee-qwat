"use client";
import { Lock, Plus, Undo2 } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import { LineRows, PlainSelect } from "@/components/finance/LineRows";
import { ReportView } from "@/components/finance/ReportView";
import { Button, Card, DataTable, FormModal, Loading, Modal, NumberInput, PagedTable, PageHead, refs, SearchBar, StatusBadge, Tabs } from "@/components/ui";
import { useAction, useApi, useLookups } from "@/lib/api";
import { today, useLang, type Both, type Ref, type Text } from "@/lib/i18n";
import { DECIDERS, OFFICE, useUser } from "@/lib/session";

type Entry = Approvable & { number: string; date: string; memo: string; source_type: string; reversed: boolean; lines: { id: number; account: Ref; debit: string; credit: string }[] };
type Period = { id: number; start: string; end: string; is_year_end: boolean; status: string; closed_by: Ref | null };
type Account = { id: number; code: string; name_en: string; name_my: string; type: string };
type JLine = { account: string; debit: string; credit: string };
const TYPES: Record<string, Text> = { asset: ["Asset", "ပိုင်ဆိုင်မှု"], liability: ["Liability", "ပေးရန်တာဝန်"], equity: ["Equity", "ရင်းနှီးငွေ"], income: ["Income", "ဝင်ငွေ"], expense: ["Expense", "စရိတ်"] };

function CloseModal({ period, onClose }: { period: Period; onClose: () => void }) {
  const { t, pick, month } = useLang();
  const { run, busy } = useAction();
  const { data } = useApi<{ blocks: Both[] }>(`periods/${period.id}/check`);
  return (
    <Modal title={`${t("Close", "ပိတ်ရန်")} ${month(period.start)}`} onClose={onClose} footer={<><Button look="outline" onClick={onClose}>{t("Cancel", "မလုပ်တော့ပါ")}</Button><Button icon={Lock} busy={busy} disabled={!data || !!data.blocks.length} onClick={async () => { if (await run(`periods/${period.id}/close`, {}, ["Period closed", "ကာလ ပိတ်ပြီးပါပြီ"])) onClose(); }}>{t("Close the month", "လကို ပိတ်မည်")}</Button></>}>
      {!data ? <Loading /> : data.blocks.length ? <><p className="font-semibold">{t("Finish these first:", "ဒါတွေကို အရင်ပြီးအောင်လုပ်ပါ -")}</p><ul className="list-disc space-y-1 ps-6">{data.blocks.map((b) => <li key={b.en}>{pick(b)}</li>)}</ul></>
        : <p>{t("Everything is ready. After closing, nothing can be posted or changed in this month. The balances carry forward.", "အားလုံး အသင့်ဖြစ်ပါပြီ။ ပိတ်ပြီးပါက ဒီလတွင် စာရင်းသွင်း/ပြင်၍ မရတော့ပါ။ လက်ကျန်များကို ရှေ့ဆက်ယူပါမည်။")}</p>}
    </Modal>
  );
}

export default function Ledger() {
  const { t, tx, pick, money, date, month } = useLang();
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
      <PageHead title={t("Account book", "စာရင်းစာအုပ်")} sub={t("For the accountant. Every payment, bill, expense and salary is written here by itself.", "စာရင်းကိုင်အတွက် ဖြစ်ပါသည်။ ငွေပေးချေမှု၊ ငွေတောင်းခံလွှာ၊ စရိတ်နှင့် လစာများ အလိုအလျောက် ဝင်ပါသည်။")}>
        {tab === "journal" && can(OFFICE) && <Button icon={Plus} onClick={() => setModal("journal")}>{t("Write a record", "လက်ဖြင့် စာရင်းသွင်း")}</Button>}
        {tab === "accounts" && can(OFFICE) && <Button icon={Plus} onClick={() => setModal("account")}>{t("New account", "ခေါင်းစဉ်အသစ်")}</Button>}
        {tab === "periods" && can(DECIDERS) && <Button icon={Plus} onClick={() => setModal("year")}>{t("Add a year", "နှစ်အသစ် ထည့်ရန်")}</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ key: "journal", label: t("All records", "မှတ်တမ်းအားလုံး") }, { key: "periods", label: t("Close a month", "လချုပ်ပိတ်ရန်") }, { key: "trial", label: t("Trial balance", "အစမ်းလက်ကျန်") }, { key: "accounts", label: t("Account names", "စာရင်းခေါင်းစဉ်များ") }]} />
      {tab === "trial" ? <ReportView name="trial-balance" params={{ end: today() }} /> : (
        <Card>
          {tab === "journal" && (
            <>
              <div className="flex flex-wrap gap-2 border-b border-line p-4">
                <SearchBar label={t("Number or text", "အမှတ် သို့မဟုတ် စာသား")} value={q} onChange={setQ} />
                <select aria-label={t("Account", "ခေါင်းစဉ်")} className="field w-auto max-w-full" value={account} onChange={(e) => setAccount(e.target.value)}><option value="">{t("Every account", "ခေါင်းစဉ်အားလုံး")}</option>{look.accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {pick(a)}</option>)}</select>
              </div>
              <PagedTable<Entry>
                path="journals" params={{ q, lines__account: account }} onRow={setOpen}
                columns={[
                  { label: t("What happened", "အကြောင်းအရာ"), cell: (e) => <><button type="button" className="text-start font-bold underline-offset-4 hover:underline" onClick={() => setOpen(e)}>{e.memo}</button><small className="block text-muted">{e.number}</small></> },
                  { label: t("Date", "ရက်စွဲ"), cell: (e) => date(e.date) }, { label: t("Amount", "ပမာဏ"), end: true, cell: (e) => money(e.lines.reduce((a, l) => a + Number(l.debit), 0)) },
                  { label: t("Status", "အခြေအနေ"), cell: (e) => e.source_type === "manual" ? <ApprovalCell item={e} what={e.memo} label={e.reversed ? ["Reversed", "ပြောင်းပြန်လုပ်ပြီး"] : undefined} /> : <StatusBadge status="posted" /> },
                ]}
              />
            </>
          )}
          {tab === "accounts" && (!accounts ? <Loading /> : <DataTable rows={accounts} columns={[{ label: t("Code", "ကုဒ်"), cell: (a) => <b>{a.code}</b> }, { label: t("Name", "အမည်"), cell: (a) => t(a.name_en, a.name_my) }, { label: t("Type", "အမျိုးအစား"), cell: (a) => tx(TYPES[a.type]) }]} />)}
          {tab === "periods" && (!periods ? <Loading /> : (
            <DataTable rows={periods} columns={[
              { label: t("Month", "လ"), cell: (p) => <><b>{month(p.start)}</b>{p.is_year_end && <small className="block text-muted">{t("Last month of the fiscal year", "ဘဏ္ဍာရေးနှစ် နောက်ဆုံးလ")}</small>}</> },
              { label: t("Status", "အခြေအနေ"), cell: (p) => p.status === "closed" ? <StatusBadge status="closed" /> : <StatusBadge status="active" label={["Open", "ဖွင့်ထား"]} /> }, { label: t("Closed by", "ပိတ်သူ"), cell: (p) => pick(p.closed_by) },
              { label: "", end: true, cell: (p) => p.id === next?.id && can(DECIDERS) && <Button small look="outline" icon={Lock} onClick={() => setClosing(p)}>{t("Close this month", "ဒီလကို ပိတ်ရန်")}</Button> },
            ]} />
          ))}
        </Card>
      )}
      {open && (
        <Modal wide title={open.number || t("Manual entry", "လက်ဖြင့် စာရင်းသွင်း")} onClose={() => setOpen(null)} footer={can(DECIDERS) && open.source_type === "manual" && open.status === "posted" && !open.reversed && !open.approval.own && <Button look="danger" icon={Undo2} busy={busy} onClick={async () => { if (await run(`journals/${open.id}/reverse`, {}, ["Reversed", "ပြောင်းပြန်လုပ်ပြီးပါပြီ"])) setOpen(null); }}>{t("Reverse", "ပြောင်းပြန်လုပ်ရန်")}</Button>}>
          <p>{date(open.date)} · {open.memo}</p>
          <DataTable rows={open.lines} columns={[{ label: t("Account", "ခေါင်းစဉ်"), cell: (l) => <><b>{l.account.code}</b> {pick(l.account)}</> }, { label: t("Debit", "ဒက်ဘစ်"), end: true, cell: (l) => Number(l.debit) > 0 && money(l.debit) }, { label: t("Credit", "ခရက်ဒစ်"), end: true, cell: (l) => Number(l.credit) > 0 && money(l.credit) }]} />
        </Modal>
      )}
      {closing && <CloseModal period={closing} onClose={() => setClosing(null)} />}
      {modal === "journal" && (
        <FormModal
          wide title={t("Manual entry", "လက်ဖြင့် စာရင်းသွင်း")} initial={{ date: today(), lines: [{ account: "", debit: "", credit: "" }, { account: "", debit: "", credit: "" }] }} submit={["Send for approval", "ခွင့်ပြုချက်တောင်းရန်"]} onClose={() => setModal(null)}
          fields={[{ name: "date", label: ["Date", "ရက်စွဲ"], type: "date", required: true, max: today() }, { name: "memo", label: ["What happened", "အကြောင်းအရာ"], required: true }]}
          save={(v) => save("journals", { ...v, lines: (v.lines as JLine[]).filter((l) => l.account).map((l) => ({ account: l.account, debit: l.debit || 0, credit: l.credit || 0 })) }, ["Sent for approval", "ခွင့်ပြုချက် တောင်းပြီးပါပြီ"])}
        >
          {(v, set) => (
            <LineRows title={t("Lines", "စာရင်းများ")} rows={v.lines as JLine[]} blank={{ account: "", debit: "", credit: "" }} onChange={(lines) => set({ lines })}
              foot={<span className={sum(v.lines, "debit") === sum(v.lines, "credit") ? "" : "text-error"}>{t("Debit", "ဒက်ဘစ်")} {money(sum(v.lines, "debit"))} · {t("Credit", "ခရက်ဒစ်")} {money(sum(v.lines, "credit"))}</span>}>
              {(row, change) => <><PlainSelect label={t("Account", "ခေါင်းစဉ်")} value={row.account} onChange={(a) => change({ account: a })} options={refs(look.accounts, pick)} /><label className="flex items-center gap-2"><span className="text-muted">{t("Debit", "ဒက်ဘစ်")}</span><NumberInput money value={row.debit} onChange={(debit) => change({ debit, credit: "" })} /></label><label className="flex items-center gap-2"><span className="text-muted">{t("Credit", "ခရက်ဒစ်")}</span><NumberInput money value={row.credit} onChange={(credit) => change({ credit, debit: "" })} /></label></>}
            </LineRows>
          )}
        </FormModal>
      )}
      {modal === "account" && <FormModal title={t("New account", "ခေါင်းစဉ်အသစ်")} onClose={() => setModal(null)} save={(v) => save("accounts", v, ["Saved", "သိမ်းပြီးပါပြီ"])} fields={[
        { name: "code", label: ["Code (4 digits)", "ကုဒ် (ဂဏန်း ၄ လုံး)"], required: true }, { name: "type", label: ["Type", "အမျိုးအစား"], type: "select", required: true, options: Object.entries(TYPES).map(([value, text]) => ({ value, label: tx(text) })) },
        { name: "name_my", label: ["Burmese name", "မြန်မာအမည်"], required: true }, { name: "name_en", label: ["English name", "အင်္ဂလိပ်အမည်"], required: true },
      ]} />}
      {modal === "year" && <FormModal title={t("Add a fiscal year", "ဘဏ္ဍာရေးနှစ် ထည့်ရန်")} onClose={() => setModal(null)} save={(v) => save("periods", { start: `${v.start}-01` }, ["12 months added", "၁၂ လ ထည့်ပြီးပါပြီ"])} fields={[{ name: "start", label: ["First month", "ပထမလ"], type: "month", required: true, full: true, hint: t("It must follow directly after the last month in the list.", "စာရင်းရှိ နောက်ဆုံးလ၏ နောက်တစ်လ ဖြစ်ရပါမည်။") }]} />}
    </>
  );
}
