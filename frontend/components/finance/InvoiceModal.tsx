"use client";
import { HandCoins, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Facts, FormInput, LinkButton, Loading, Modal, StatusBadge, type Student } from "@/components/ui";
import { useAction, useApi } from "@/lib/api";
import { useLang, type Both, type Ref } from "@/lib/i18n";

export type Invoice = {
  id: number; number: string; student: Student; issue_date: string; due_date: string; original_due_date: string;
  total: string; credited: string; paid: string; balance: string; state: string;
};
export type InvoiceDetail = Invoice & {
  lines: { id: number; kind: string; text_en: string; text_my: string; amount: string }[];
  credits: { number: string; date: string; amount: string; reason: string }[];
  payments: { id: number; number: string; date: string; amount: string }[];
  part: { order: number; count: number; late_fee: string; grace_days: number; year: Both } | null;
  created_by: Ref | null;
  follow_ups: { id: number; created_at: string; kind: string; note: string; created_by: Ref }[];
};

export function InvoiceLines({ invoice }: { invoice: InvoiceDetail }) {
  const { t, money, date } = useLang();
  const row = "flex justify-between gap-4 py-1.5";
  return (
    <div className="divide-y divide-line">
      {invoice.lines.map((l) => <div key={l.id} className={row}><span>{t(l.text_en, l.text_my)}</span><span className="num">{money(l.amount)}</span></div>)}
      <div className={`${row} font-bold`}><span>{t("Total", "စုစုပေါင်း")}</span><span className="num">{money(invoice.total)}</span></div>
      {invoice.credits.map((c) => <div key={c.number} className={row}><span>{t("Taken off (credit note)", "လျှော့ပေးငွေ (ခရက်ဒစ်နုတ်)")} {c.number}<small className="block text-muted">{c.reason}</small></span><span className="num">−{money(c.amount)}</span></div>)}
      {invoice.payments.map((p) => <div key={p.id} className={row}><span>{t("Receipt", "ပြေစာ")} {p.number}<small className="block text-muted">{date(p.date)}</small></span><span className="num">−{money(p.amount)}</span></div>)}
      <div className={`${row} text-lg font-extrabold`}><span>{t("Still to pay", "ပေးရန်ကျန်")}</span><span className="num">{money(invoice.balance)}</span></div>
    </div>
  );
}

export function InvoiceModal({ id, onClose, action }: { id: number; onClose: () => void; action?: ReactNode }) {
  const { t, date, pick } = useLang();
  const { data } = useApi<InvoiceDetail>(`invoices/${id}`);
  const { busy, run } = useAction();
  const [note, setNote] = useState("");
  return (
    <Modal
      title={data ? `${t("Bill", "ငွေတောင်းခံလွှာ")} ${data.number}` : "…"} onClose={onClose}
      footer={data && (
        <>
          {action}
          <LinkButton look="outline" icon={Printer} href={`/print/invoice/${id}`} target="_blank">{t("Print", "ပုံနှိပ်ရန်")}</LinkButton>
          {Number(data.balance) > 0 && <LinkButton icon={HandCoins} href={`/finance/collection?student=${data.student.id}`}>{t("Take payment", "ငွေလက်ခံရန်")}</LinkButton>}
        </>
      )}
    >
      {!data ? <Loading /> : (
        <>
          <Facts items={[
            [t("Student", "ကျောင်းသား"), `${data.student.code} ${t(data.student.name_en, data.student.name_my)}`],
            [t("Grade", "အတန်း"), pick(data.student.grade)],
            [t("Bill date", "တောင်းခံသည့်ရက်"), date(data.issue_date)],
            [t("Pay by", "နောက်ဆုံးရက်"), date(data.due_date)],
          ]} />
          <StatusBadge status={data.state} />
          <InvoiceLines invoice={data} />
          <h3 className="font-bold">{t("Calls and notes", "ဆက်သွယ်မှုမှတ်တမ်း")}</h3>
          {data.follow_ups.map((f) => <p key={f.id} className="border-s-4 border-soft ps-3">{f.note}<small className="block text-muted">{date(f.created_at)} · {pick(f.created_by)}</small></p>)}
          <div className="flex items-end gap-2">
            <div className="flex-1"><FormInput label={t("Add a note about a call or visit", "ဖုန်းခေါ်/တွေ့ဆုံမှု မှတ်ချက်")} value={note} onChange={setNote as never} /></div>
            <Button look="secondary" busy={busy} disabled={!note.trim()} onClick={async () => { if (await run(`invoices/${id}/follow-up`, { note }, ["Note saved", "မှတ်ချက် သိမ်းပြီးပါပြီ"])) setNote(""); }}>{t("Add", "ထည့်ရန်")}</Button>
          </div>
        </>
      )}
    </Modal>
  );
}
