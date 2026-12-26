"use client";
import { useParams } from "next/navigation";
import type { InvoiceDetail } from "@/components/finance/InvoiceModal";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { QrPicture } from "@/components/finance/QrPicture";
import { ErrorNote, Loading, StatusBadge } from "@/components/finance/ui";
import { useApi, useLookups } from "@/lib/finance/api";
import { useLang } from "@/lib/finance/i18n";

export default function InvoicePrint() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, date, digits, n, both } = useLang();
  const { data, error } = useApi<InvoiceDetail>(`invoices/${id}`);
  const accounts = useLookups().money_accounts.filter((a) => a.is_active);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  const { student, part } = data;
  const sum = (kind: string) => data.lines.filter((l) => l.kind === kind).reduce((s, l) => s + Number(l.amount), 0);
  const [discount, late] = [Math.abs(sum("discount")), sum("late_fee")];
  const minus = (value: string | number) => `−${money(Math.abs(Number(value)))}`;
  const totals: [string, string, boolean][] = [
    [t("print.fees"), money(sum("charge")), discount > 0 || late > 0],
    [t("common.discount"), minus(discount), discount > 0],
    [t("common.lateFee"), money(late), late > 0],
    [t("common.total"), money(data.total), true],
    [t("print.takenOffLater"), minus(data.credited), Number(data.credited) > 0],
    [t("print.alreadyPaid"), minus(data.paid), Number(data.paid) > 0],
  ];
  const owes = Number(data.balance) > 0;
  const ways = accounts.filter((a) => a.kind !== "cash" && (a.number || a.qr));
  const codes = ways.filter((a) => a.qr);
  const history = [
    ...data.payments.map((p) => ({ date: p.date, number: p.number, text: t("print.paymentReceived"), amount: p.amount })),
    ...data.credits.map((c) => ({ date: c.date, number: c.number, text: `${t("print.takenOff")}: ${c.reason}`, amount: c.amount })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Paper title={t("print.invoice")} number={data.number} badge={<StatusBadge status={data.state} />} file={`${data.number} ${student.code}`}>
      <Blocks items={[
        { title: t("print.billTo"), lead: pick(student.guardian), rows: [[t("common.student"), both(student.name_en, student.name_my)], [t("print.studentId"), student.code], [t("common.grade"), pick(student.grade)]] },
        { title: t("print.billDetails"), rows: [
          [t("common.billDate"), date(data.issue_date)], [t("print.payBy"), <span key="due" className="text-[17px] font-bold">{date(data.due_date)}</span>],
          [t("common.schoolYear"), pick(part?.year)], [t("print.payment"), part && t("print.of", { count: n(part.count), order: n(part.order) })],
        ] },
      ]} />
      <PaperTable rows={data.lines} columns={[
        { label: t("print.no"), narrow: true, cell: (_, i) => digits(i + 1) }, { label: t("print.description"), cell: (l) => both(l.text_en, l.text_my) },
        { label: t("common.amount"), end: true, cell: (l) => Number(l.amount) < 0 ? minus(l.amount) : money(l.amount) },
      ]} />
      <div className="flex break-inside-avoid items-start justify-between gap-3">
        {owes && codes.length > 0 && (
          <ul aria-label={t("print.howToPay")} className="flex max-w-[336px] flex-wrap gap-2">
            {codes.map((a) => <li key={a.id} className="w-[106px] text-center text-[12px] leading-tight font-semibold"><QrPicture account={a} size={106} className="mb-1 p-0.5!" />{pick(a)}{a.number && <span className="num block">{a.number}</span>}</li>)}
          </ul>
        )}
        <Totals rows={totals.filter(([, , show]) => show).map(([label, value]) => [label, value])} label={owes ? t("print.amountToPay") : t("print.nothingLeftToPay")} amount={money(data.balance)} />
      </div>
      {owes && (
        <section className="break-inside-avoid rounded-(--button-radius) bg-(--background) px-5 py-4">
          <h2 className="mb-1.5 font-bold">{t("print.howToPay")}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-0.5">
            <dt>{t("common.cash")}</dt><dd className="font-semibold">{t("print.atTheSchoolFinanceOffice")}</dd>
            {ways.filter((a) => !a.qr).map((a) => <div key={a.id} className="contents"><dt>{pick(a)}</dt><dd className="num font-semibold">{a.number}</dd></div>)}
            {codes.length > 0 && <><dt>{t("settings.qrCode")}</dt><dd className="font-semibold">{t("print.scanACodeAbove", { names: codes.map(pick).join(", ") })}</dd></>}
          </dl>
          {!!ways.length && <p className="mt-2">{t("print.whenYouTransferWriteInThe", { number: data.number })}</p>}
          {part && Number(part.late_fee) > 0 && <p className="mt-1">{t("print.aLateFeeOfIsAdded", { lateFeeMoney: money(part.late_fee), graceDays: n(part.grace_days) })}</p>}
        </section>
      )}
      {!!history.length && (
        <section>
          <h2 className="mb-1.5 text-[13px] font-bold text-(--brand-primary)">{t("print.paymentsSoFar")}</h2>
          <PaperTable rows={history} columns={[{ label: t("common.date"), cell: (h) => date(h.date) }, { label: t("print.number"), cell: (h) => h.number }, { label: t("print.details"), cell: (h) => h.text }, { label: t("common.amount"), end: true, cell: (h) => money(h.amount) }]} />
        </section>
      )}
      <Signatures people={[[t("print.preparedBy"), pick(data.created_by)], [t("print.schoolStampAndSignature")]]} />
    </Paper>
  );
}
