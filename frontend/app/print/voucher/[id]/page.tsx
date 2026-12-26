"use client";
import { useParams } from "next/navigation";
import type { Expense } from "@/app/finance/expenses/page";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useLang } from "@/lib/i18n";

/** Paper proof that an approved expense was paid. It exists only after the payment. */
export default function VoucherPrint() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, date } = useLang();
  const { data, error } = useApi<Expense>(`expenses/${id}`);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  if (!data.voucher) return <p className="p-8 text-center text-lg font-semibold">{t("This expense is not paid yet, so there is no voucher.", "ဒီစရိတ်ကို မပေးချေရသေးလို့ ငွေပေးချေဘောက်ချာ မရှိသေးပါ။")}</p>;
  return (
    <Paper title={t("Payment voucher", "ငွေပေးချေဘောက်ချာ")} number={data.voucher} badge={<StatusBadge status={data.status} />} file={data.voucher}>
      <Blocks items={[
        { title: t("Paid to", "ငွေလက်ခံသူ"), lead: data.supplier ? pick(data.supplier) : "……………………………………", rows: [[t("Kind of expense", "စရိတ်အမျိုးအစား"), pick(data.category)], [t("Expense number", "စရိတ်အမှတ်"), data.number], [t("Bill date", "ဘောက်ချာရက်စွဲ"), date(data.date)]] },
        { title: t("Payment details", "ငွေပေးချေမှု အချက်အလက်"), rows: [[t("Paid on", "ပေးသည့်ရက်"), date(data.paid_on)], [t("Paid from", "ပေးသည့်စာရင်း"), pick(data.paid_from)], [t("Transfer number", "ငွေလွှဲအမှတ်စဉ်"), data.reference]] },
      ]} />
      <PaperTable rows={[data]} columns={[{ label: t("What for", "ဘာအတွက်"), cell: (e) => e.description }, { label: t("Amount", "ပမာဏ"), end: true, cell: (e) => money(e.amount) }]} />
      <Totals rows={[]} label={t("Amount paid", "ပေးချေငွေ")} amount={money(data.amount)} />
      <Signatures people={[[t("Asked by", "တင်သူ"), pick(data.approval.by)], [t("Approved by", "ခွင့်ပြုသူ"), pick(data.approval.decided_by)], [t("Money received by", "ငွေလက်ခံသူ"), data.supplier ? pick(data.supplier) : ""]]} />
    </Paper>
  );
}
