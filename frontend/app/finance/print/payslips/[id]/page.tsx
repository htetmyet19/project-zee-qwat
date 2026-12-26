"use client";
import { useParams } from "next/navigation";
import type { Run } from "@/app/finance/(portal)/payroll/page";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/finance/ui";
import { useApi } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

export default function Payslips() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, month, date, digits } = useLang();
  const { data, error } = useApi<Run>(`payroll/${id}`);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  return data.items.map((i, index) => {
    const lines: [string, string, boolean][] = [
      [t("common.salary"), i.base, false], [t("common.allowance"), i.allowance, false], [t("common.bonusOrExtraPay"), i.extra, false],
      [`${t("print.unpaidLeave")} (${digits(Number(i.unpaid_days))}/${digits(i.working_days ?? 0)} ${t("print.days")})`, i.absence_cut, true],
      [t("common.deductions"), i.deduction, true], [t("print.advanceTakenBack"), i.advance_cut, true],
    ];
    return (
      <Paper key={i.id} title={t("print.payslip")} number={month(data.month)} badge={data.status !== "paid" && <StatusBadge status={data.status} />} file={`Payslips ${data.month.slice(0, 7)}`} breakAfter={index < data.items.length - 1}>
        <Blocks items={[
          { title: t("print.staffMember"), lead: pick(i.staff), rows: [[t("print.staffId"), i.staff.code], [t("print.position"), pick(i.position)]] },
          { title: t("print.salaryDetails"), rows: [[t("common.month"), month(data.month)], [t("print.paidOn"), date(data.paid_on)]] },
        ]} />
        <PaperTable rows={lines.filter(([, v], n) => n === 0 || Number(v) > 0)} columns={[{ label: t("print.description"), cell: ([label]) => label }, { label: t("common.amount"), end: true, cell: ([, value, minus]) => `${minus ? "−" : ""}${money(value)}` }]} />
        <Totals rows={[]} label={t("print.netPay")} amount={money(i.net)} />
        {i.note && <p className="rounded-(--button-radius) bg-(--background) px-5 py-3">{i.note}</p>}
        <Signatures people={[[t("print.finance")], [t("print.receivedBy"), pick(i.staff)]]} />
      </Paper>
    );
  });
}
