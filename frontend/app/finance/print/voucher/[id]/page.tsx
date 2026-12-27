"use client";
import { useParams } from "next/navigation";
import type { Expense } from "@/app/finance/(portal)/expenses/page";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/finance/ui";
import { useApi } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

/** Paper proof that an approved expense was paid. It exists only after the payment. */
export default function VoucherPrint() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, date } = useLang();
  const { data, error } = useApi<Expense>(`expenses/${id}`);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  if (!data.voucher) return <p className="p-8 text-center text-(length:--font-size-section) font-semibold">{t("print.thisExpenseIsNotPaidYet")}</p>;
  return (
    <Paper title={t("print.paymentVoucher")} number={data.voucher} badge={<StatusBadge status={data.status} />} file={data.voucher}>
      <Blocks items={[
        { title: t("print.paidTo"), lead: data.supplier ? pick(data.supplier) : "……………………………………", rows: [[t("common.kindOfExpense"), pick(data.category)], [t("print.expenseNumber"), data.number], [t("common.billDate2"), date(data.date)]] },
        { title: t("print.paymentDetails"), rows: [[t("print.paidOn"), date(data.paid_on)], [t("print.paidFrom"), pick(data.paid_from)], [t("common.transferNumber"), data.reference]] },
      ]} />
      <PaperTable rows={[data]} columns={[{ label: t("print.whatFor"), cell: (e) => e.description }, { label: t("common.amount"), end: true, cell: (e) => money(e.amount) }]} />
      <Totals rows={[]} label={t("print.amountPaid")} amount={money(data.amount)} />
      <Signatures people={[[t("print.askedBy"), pick(data.approval.by)], [t("print.approvedBy"), pick(data.approval.decided_by)], [t("print.moneyReceivedBy"), data.supplier ? pick(data.supplier) : ""]]} />
    </Paper>
  );
}
