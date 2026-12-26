"use client";
import { useParams } from "next/navigation";
import type { Payment } from "@/app/finance/(portal)/collection/page";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/finance/ui";
import { useApi, useLookups } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

export default function Receipt() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, date, both } = useLang();
  const { data, error } = useApi<Payment>(`payments/${id}`);
  const note = useLookups().receipt_note;
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  return (
    <Paper title={t("print.receipt")} number={data.number} badge={data.status !== "posted" && <StatusBadge status={data.status} />} file={`${data.number || "receipt"} ${data.student.code}`}>
      <Blocks items={[
        { title: t("print.receivedFrom"), lead: pick(data.student.guardian), rows: [[t("common.student"), both(data.student.name_en, data.student.name_my)], [t("print.studentId"), data.student.code], [t("common.grade"), pick(data.student.grade)]] },
        { title: t("print.paymentDetails"), rows: [[t("common.date"), date(data.date)], [t("common.paidBy"), pick(data.account)], [t("common.transferNumber"), data.reference]] },
      ]} />
      {!!data.allocations.length && <PaperTable rows={data.allocations} columns={[{ label: t("print.paidForInvoice"), cell: (a) => a.number }, { label: t("print.paid"), end: true, cell: (a) => money(a.amount) }, { label: t("print.stillToPayNow"), end: true, cell: (a) => money(a.balance) }]} />}
      <Totals rows={Number(data.unallocated) > 0 ? [[t("print.keptAsAnAdvance"), money(data.unallocated)]] : []} label={t("print.amountReceived")} amount={money(data.amount)} />
      {pick(note) && <p className="rounded-(--button-radius) bg-(--background) px-5 py-3">{pick(note)}</p>}
      <Signatures people={[[t("print.paidBy")], [t("print.receivedBy"), pick(data.created_by)]]} />
    </Paper>
  );
}
