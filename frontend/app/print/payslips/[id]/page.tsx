"use client";
import { useParams } from "next/navigation";
import type { Run } from "@/app/finance/payroll/page";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export default function Payslips() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, month, date, digits } = useLang();
  const { data, error } = useApi<Run>(`payroll/${id}`);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  return data.items.map((i, index) => {
    const lines: [string, string, boolean][] = [
      [t("Salary", "လစာ"), i.base, false], [t("Allowance", "ထောက်ပံ့ကြေး"), i.allowance, false], [t("Bonus or extra pay", "ဆုကြေး/အပိုကြေး"), i.extra, false],
      [`${t("Unpaid leave", "လစာမဲ့ခွင့်")} (${digits(Number(i.unpaid_days))}/${digits(i.working_days ?? 0)} ${t("days", "ရက်")})`, i.absence_cut, true],
      [t("Deductions", "ဖြတ်တောက်ငွေ"), i.deduction, true], [t("Advance taken back", "ကြိုတင်လစာ ပြန်ဖြတ်"), i.advance_cut, true],
    ];
    return (
      <Paper key={i.id} title={t("Payslip", "လစာဖြတ်ပိုင်း")} number={month(data.month)} badge={data.status !== "paid" && <StatusBadge status={data.status} />} file={`Payslips ${data.month.slice(0, 7)}`} breakAfter={index < data.items.length - 1}>
        <Blocks items={[
          { title: t("Staff member", "ဝန်ထမ်း"), lead: pick(i.staff), rows: [[t("Staff ID", "ဝန်ထမ်းအမှတ်"), i.staff.code], [t("Position", "ရာထူး"), pick(i.position)]] },
          { title: t("Salary details", "လစာ အချက်အလက်"), rows: [[t("Month", "လ"), month(data.month)], [t("Paid on", "ပေးသည့်ရက်"), date(data.paid_on)]] },
        ]} />
        <PaperTable rows={lines.filter(([, v], n) => n === 0 || Number(v) > 0)} columns={[{ label: t("Description", "အကြောင်းအရာ"), cell: ([label]) => label }, { label: t("Amount", "ပမာဏ"), end: true, cell: ([, value, minus]) => `${minus ? "−" : ""}${money(value)}` }]} />
        <Totals rows={[]} label={t("Net pay", "လက်ခံရရှိငွေ")} amount={money(i.net)} />
        {i.note && <p className="rounded-btn bg-page px-5 py-3">{i.note}</p>}
        <Signatures people={[[t("Finance", "ဘဏ္ဍာရေး")], [t("Received by", "လက်ခံသူ"), pick(i.staff)]]} />
      </Paper>
    );
  });
}
