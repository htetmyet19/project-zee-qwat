"use client";
import { useParams } from "next/navigation";
import type { Payment } from "@/app/finance/collection/page";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/ui";
import { useApi, useLookups } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export default function Receipt() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, date } = useLang();
  const { data, error } = useApi<Payment>(`payments/${id}`);
  const note = useLookups().receipt_note;
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  return (
    <Paper title={t("Receipt", "ငွေလက်ခံပြေစာ")} number={data.number} badge={data.status !== "posted" && <StatusBadge status={data.status} />} file={`${data.number || "receipt"} ${data.student.code}`}>
      <Blocks items={[
        { title: t("Received from", "ပေးသွင်းသူ"), lead: pick(data.student.guardian), rows: [[t("Student", "ကျောင်းသား"), t(data.student.name_en, data.student.name_my)], [t("Student ID", "ကျောင်းသားအမှတ်"), data.student.code], [t("Grade", "အတန်း"), pick(data.student.grade)]] },
        { title: t("Payment details", "ငွေပေးချေမှု အချက်အလက်"), rows: [[t("Date", "ရက်စွဲ"), date(data.date)], [t("Paid by", "ပေးချေနည်း"), pick(data.account)], [t("Transfer number", "ငွေလွှဲအမှတ်စဉ်"), data.reference]] },
      ]} />
      {!!data.allocations.length && <PaperTable rows={data.allocations} columns={[{ label: t("Paid for invoice", "ပေးချေသည့် ငွေတောင်းခံလွှာ"), cell: (a) => a.number }, { label: t("Paid", "ပေးချေငွေ"), end: true, cell: (a) => money(a.amount) }, { label: t("Still to pay now", "ယခု ပေးရန်ကျန်"), end: true, cell: (a) => money(a.balance) }]} />}
      <Totals rows={Number(data.unallocated) > 0 ? [[t("Kept as an advance", "ကြိုတင်ငွေအဖြစ် ကျန်ရှိ"), money(data.unallocated)]] : []} label={t("Amount received", "လက်ခံရရှိငွေ")} amount={money(data.amount)} />
      {pick(note) && <p className="rounded-btn bg-page px-5 py-3">{pick(note)}</p>}
      <Signatures people={[[t("Paid by", "ပေးသွင်းသူ")], [t("Received by", "လက်ခံသူ"), pick(data.created_by)]]} />
    </Paper>
  );
}
