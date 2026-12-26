"use client";
import { useParams } from "next/navigation";
import type { InvoiceDetail } from "@/components/finance/InvoiceModal";
import { Blocks, Paper, PaperTable, Signatures, Totals } from "@/components/finance/Paper";
import { ErrorNote, Loading, StatusBadge } from "@/components/ui";
import { useApi, useLookups } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export default function InvoicePrint() {
  const { id } = useParams<{ id: string }>();
  const { t, pick, money, date, digits, n } = useLang();
  const { data, error } = useApi<InvoiceDetail>(`invoices/${id}`);
  const accounts = useLookups().money_accounts.filter((a) => a.is_active);
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  const { student, part } = data;
  const sum = (kind: string) => data.lines.filter((l) => l.kind === kind).reduce((s, l) => s + Number(l.amount), 0);
  const [discount, late] = [Math.abs(sum("discount")), sum("late_fee")];
  const minus = (value: string | number) => `−${money(Math.abs(Number(value)))}`;
  const totals: [string, string, boolean][] = [
    [t("Fees", "ကြေးများ"), money(sum("charge")), discount > 0 || late > 0],
    [t("Discount", "လျှော့ငွေ"), minus(discount), discount > 0],
    [t("Late fee", "နောက်ကျကြေး"), money(late), late > 0],
    [t("Total", "စုစုပေါင်း"), money(data.total), true],
    [t("Taken off later", "ထပ်မံ လျှော့ပေးငွေ"), minus(data.credited), Number(data.credited) > 0],
    [t("Already paid", "ပေးပြီးငွေ"), minus(data.paid), Number(data.paid) > 0],
  ];
  const owes = Number(data.balance) > 0;
  const ways = accounts.filter((a) => a.kind !== "cash" && a.number);
  const history = [
    ...data.payments.map((p) => ({ date: p.date, number: p.number, text: t("Payment received", "ငွေလက်ခံရရှိ"), amount: p.amount })),
    ...data.credits.map((c) => ({ date: c.date, number: c.number, text: `${t("Taken off", "လျှော့ပေးငွေ")}: ${c.reason}`, amount: c.amount })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Paper title={t("Invoice", "ငွေတောင်းခံလွှာ")} number={data.number} badge={<StatusBadge status={data.state} />} file={`${data.number} ${student.code}`}>
      <Blocks items={[
        { title: t("Bill to", "ပေးချေရမည့်သူ"), lead: pick(student.guardian), rows: [[t("Student", "ကျောင်းသား"), t(student.name_en, student.name_my)], [t("Student ID", "ကျောင်းသားအမှတ်"), student.code], [t("Grade", "အတန်း"), pick(student.grade)]] },
        { title: t("Bill details", "တောင်းခံမှု အချက်အလက်"), rows: [
          [t("Bill date", "တောင်းခံသည့်ရက်"), date(data.issue_date)], [t("Pay by", "နောက်ဆုံးပေးရမည့်ရက်"), <span key="due" className="text-[17px] font-extrabold">{date(data.due_date)}</span>],
          [t("School year", "ပညာသင်နှစ်"), pick(part?.year)], [t("Payment", "အရစ်"), part && t(`${part.order} of ${part.count}`, `${n(part.count)} ရစ်အနက် ${n(part.order)}`)],
        ] },
      ]} />
      <PaperTable rows={data.lines} columns={[
        { label: t("No.", "စဉ်"), narrow: true, cell: (_, i) => digits(i + 1) }, { label: t("Description", "အကြောင်းအရာ"), cell: (l) => t(l.text_en, l.text_my) },
        { label: t("Amount", "ပမာဏ"), end: true, cell: (l) => Number(l.amount) < 0 ? minus(l.amount) : money(l.amount) },
      ]} />
      <Totals rows={totals.filter(([, , show]) => show).map(([label, value]) => [label, value])} label={owes ? t("Amount to pay", "ပေးရန်ကျန်ငွေ") : t("Nothing left to pay", "ပေးရန် မကျန်ပါ")} amount={money(data.balance)} />
      {owes && (
        <section className="break-inside-avoid rounded-btn bg-page px-5 py-4">
          <h2 className="mb-1.5 font-bold">{t("How to pay", "ငွေပေးချေနည်း")}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-0.5">
            <dt>{t("Cash", "ငွေသား")}</dt><dd className="font-semibold">{t("At the school finance office", "ကျောင်း ဘဏ္ဍာရေးရုံးခန်းတွင်")}</dd>
            {ways.map((a) => <div key={a.id} className="contents"><dt>{pick(a)}</dt><dd className="num font-semibold">{a.number}</dd></div>)}
          </dl>
          {!!ways.length && <p className="mt-2">{t(`When you transfer, write ${data.number} in the note and keep the transfer slip.`, `ငွေလွှဲသည့်အခါ မှတ်ချက်တွင် ${data.number} ဟု ရေးပြီး ငွေလွှဲပြေစာကို သိမ်းထားပါ။`)}</p>}
          {part && Number(part.late_fee) > 0 && <p className="mt-1">{t(`A late fee of ${money(part.late_fee)} is added if it is not paid within ${part.grace_days} days after the pay-by date.`, `နောက်ဆုံးရက်မှ ${n(part.grace_days)} ရက်အတွင်း မပေးချေပါက နောက်ကျကြေး ${money(part.late_fee)} ထပ်ပေါင်းပါမည်။`)}</p>}
        </section>
      )}
      {!!history.length && (
        <section>
          <h2 className="mb-1.5 text-[13px] font-bold text-brand">{t("Payments so far", "ယခင် ပေးချေမှုများ")}</h2>
          <PaperTable rows={history} columns={[{ label: t("Date", "ရက်စွဲ"), cell: (h) => date(h.date) }, { label: t("Number", "အမှတ်"), cell: (h) => h.number }, { label: t("Details", "အသေးစိတ်"), cell: (h) => h.text }, { label: t("Amount", "ပမာဏ"), end: true, cell: (h) => money(h.amount) }]} />
        </section>
      )}
      <Signatures people={[[t("Prepared by", "ပြင်ဆင်သူ"), pick(data.created_by)], [t("School stamp and signature", "ကျောင်းတံဆိပ်နှင့် လက်မှတ်")]]} />
    </Paper>
  );
}
