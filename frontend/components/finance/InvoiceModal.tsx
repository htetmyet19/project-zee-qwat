"use client";
import { HandCoins, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Facts, FormInput, LinkButton, Loading, Modal, StatusBadge, type Student } from "@/components/finance/ui";
import { useAction, useApi } from "@/lib/finance/api";
import { useLang, type Both, type Ref } from "@/lib/finance/i18n";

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
  const { t, money, date, both } = useLang();
  const row = "flex justify-between gap-4 py-2";
  return (
    <div className="divide-y divide-(--border)">
      {invoice.lines.map((l) => <div key={l.id} className={row}><span>{both(l.text_en, l.text_my)}</span><span className="num">{money(l.amount)}</span></div>)}
      <div className={`${row} font-bold`}><span>{t("common.total")}</span><span className="num">{money(invoice.total)}</span></div>
      {invoice.credits.map((c) => <div key={c.number} className={row}><span>{t("invoiceModal.takenOffCreditNote")} {c.number}<small className="block text-(--text-secondary)">{c.reason}</small></span><span className="num">−{money(c.amount)}</span></div>)}
      {invoice.payments.map((p) => <div key={p.id} className={row}><span>{t("common.receipt")} {p.number}<small className="block text-(--text-secondary)">{date(p.date)}</small></span><span className="num">−{money(p.amount)}</span></div>)}
      <div className={`${row} text-(length:--font-size-section) font-bold`}><span>{t("common.stillToPay")}</span><span className="num">{money(invoice.balance)}</span></div>
    </div>
  );
}

export function InvoiceModal({ id, onClose, action }: { id: number; onClose: () => void; action?: ReactNode }) {
  const { t, date, pick, both } = useLang();
  const { data } = useApi<InvoiceDetail>(`invoices/${id}`);
  const { busy, run } = useAction();
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState(false);
  return (
    <Modal
      title={data ? `${t("common.bill")} ${data.number}` : "…"} onClose={onClose}
      footer={data && (
        <>
          {action}
          <LinkButton look="outline" icon={Printer} href={`/finance/print/invoice/${id}`} target="_blank">{t("common.print")}</LinkButton>
          {Number(data.balance) > 0 && <LinkButton icon={HandCoins} href={`/finance/collection?student=${data.student.id}`}>{t("invoiceModal.takePayment")}</LinkButton>}
        </>
      )}
    >
      {!data ? <Loading /> : (
        <>
          <Facts items={[
            [t("common.student"), `${data.student.code} ${both(data.student.name_en, data.student.name_my)}`],
            [t("common.grade"), pick(data.student.grade)],
            [t("common.billDate"), date(data.issue_date)],
            [t("common.payBy"), date(data.due_date)],
          ]} />
          <StatusBadge status={data.state} />
          <InvoiceLines invoice={data} />
          <h3 className="font-bold">{t("invoiceModal.callsAndNotes")}</h3>
          {data.follow_ups.map((f) => <p key={f.id} className="border-s-4 border-(--brand-accent) ps-3">{f.note}<small className="block text-(--text-secondary)">{date(f.created_at)} · {pick(f.created_by)}</small></p>)}
          <div className="flex items-start gap-2">
            <div className="flex-1"><FormInput label={t("invoiceModal.addANoteAboutACall")} value={note} onChange={setNote as never} error={asked && !note.trim() ? "ui.fillInThisField" : undefined} /></div>
            <Button look="secondary" className="mt-6" busy={busy} onClick={async () => { setAsked(true); if (note.trim() && await run(`invoices/${id}/follow-up`, { note }, "invoiceModal.noteSaved")) { setNote(""); setAsked(false); } }}>{t("invoiceModal.add")}</Button>
          </div>
        </>
      )}
    </Modal>
  );
}
