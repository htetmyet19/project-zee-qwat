"use client";
import { Plus, Wallet } from "lucide-react";
import { useState } from "react";
import { ApprovalCell, type Approvable } from "@/components/finance/Approval";
import type { Invoice } from "@/components/finance/InvoiceModal";
import { PayoutModal } from "@/components/finance/PayoutModal";
import { Button, Card, FormModal, PagedTable, PageHead } from "@/components/finance/ui";
import { useAction, useApi, type Page } from "@/lib/finance/api";
import { useLang, type Ref, type Text } from "@/lib/finance/i18n";
import { useStudentChoice } from "@/lib/finance/useStudentChoice";
import type { Payment } from "../collection/page";

type Correction = Approvable & { kind: string; student: Ref; payment: Ref | null; invoice: Ref | null; amount: string; reason: string; paid_from: Ref | null; paid_on: string | null };
const KINDS: Record<string, Text> = { refund: "refunds.giveMoneyBack", credit_note: "refunds.lowerABill", reversal: "refunds.cancelAWrongReceipt" };
const HELP: Record<string, Text> = {
  refund: "refunds.forMoneyTheFamilyPaidBeyond",
  credit_note: "refunds.theBillWasTooHighIf",
  reversal: "refunds.thePaymentWasEnteredByMistake",
};

export default function Refunds() {
  const { t, tx, pick, money, date } = useLang();
  const { save } = useAction();
  const [adding, setAdding] = useState(false);
  const [pay, setPay] = useState<Correction | null>(null);
  const choice = useStudentChoice();
  const on = (path: string) => (choice.id ? path : null);
  const receipts = useApi<Page<Payment>>(on("payments"), { student: choice.id, status: "posted", page_size: 100 }).data?.results ?? [];
  const invoices = useApi<Page<Invoice>>(on("invoices"), { student: choice.id, page_size: 100 }).data?.results ?? [];
  return (
    <>
      <PageHead title={t("common.refundsAndMistakes")} sub={t("refunds.giveMoneyBackOrFixA")}>
        <Button icon={Plus} onClick={() => { choice.clear(); setAdding(true); }}>{t("refunds.newRequest")}</Button>
      </PageHead>
      <Card>
        <PagedTable<Correction>
          path="corrections"
          columns={[
            { label: t("common.student"), cell: (c) => <><b>{pick(c.student)}</b><small className="block text-(--text-secondary)">{pick(c.payment ?? c.invoice)}</small></> },
            { label: t("refunds.what"), cell: (c) => <><b>{tx(KINDS[c.kind])}</b><small className="block text-(--text-secondary)">{c.reason}</small></> },
            { label: t("common.amount"), end: true, cell: (c) => <b className="text-(length:--font-size-section)">{money(c.amount)}</b> },
            { label: t("common.status"), cell: (c) => <div className="flex flex-col items-end gap-2 min-[701px]:items-start"><ApprovalCell item={c} what={<><b>{tx(KINDS[c.kind])}: {money(c.amount)}</b><br />{pick(c.student)} · {c.reason}</>} />{c.paid_on && <small className="text-(--text-secondary)">{pick(c.paid_from)} · {date(c.paid_on)}</small>}{c.kind === "refund" && c.status === "approved" && <Button small icon={Wallet} onClick={() => setPay(c)}>{t("refunds.payBack")}</Button>}</div> },
          ]}
        />
      </Card>
      {pay && <PayoutModal title={t("refunds.payBack2")} path={`corrections/${pay.id}/pay`} amount={pay.amount} evidence onClose={() => setPay(null)} />}
      {adding && (
        <FormModal
          title={t("refunds.newRequest")} submit={"common.sendForApproval"} onClose={() => setAdding(false)}
          fields={(v) => {
            choice.watch(v.student);
            const rows = v.kind === "refund" ? receipts.filter((p) => Number(p.unallocated) > 0) : receipts;
            return [
              { name: "kind", label: "refunds.whatDoYouNeedToDo", type: "choice", required: true, options: Object.entries(KINDS).map(([value, text]) => ({ value, label: tx(text), note: tx(HELP[value]) })) },
              { name: "student", label: "common.student", type: "student", required: true },
              { name: "payment", label: "common.receipt", type: "select", required: true, full: true, show: (x) => x.kind && x.kind !== "credit_note", options: rows.map((p) => ({ value: p.id, label: `${p.number} · ${date(p.date)} · ${money(v.kind === "refund" ? p.unallocated : p.amount)}` })), hint: v.kind === "refund" && choice.id && !rows.length ? t("refunds.thisStudentHasNoExtraMoney") : undefined },
              { name: "invoice", label: "common.bill", type: "select", required: true, full: true, show: (x) => x.kind === "credit_note", options: invoices.map((i) => ({ value: i.id, label: `${i.number} · ${money(i.total)}` })) },
              { name: "amount", label: "common.amountKs", type: "money", required: true, show: (x) => x.kind !== "reversal" },
              { name: "reason", label: "common.reason", type: "textarea", required: true },
            ];
          }}
          save={(v) => save("corrections", { kind: v.kind, reason: v.reason, payment: v.kind === "credit_note" ? undefined : v.payment, invoice: v.kind === "credit_note" ? v.invoice : undefined, amount: v.kind === "reversal" ? undefined : v.amount }, "common.sentForApproval")}
        />
      )}
    </>
  );
}
