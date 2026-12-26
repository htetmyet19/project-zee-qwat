import { PrintButton } from "../../../../_components/PrintButton";
import { SampleDataBadge } from "../../../../_components/StatusBadge";
import { TextLink } from "../../../../_components/TextLink";
import { getReceipt } from "../../../../_lib/data";
import { getText } from "../../../../_lib/format";

import "../../../../_components/print-area.css";

export default async function ReceiptPage({
  params,
}: PageProps<"/parents/[childId]/fees/receipts/[receiptId]">) {
  const { childId, receiptId } = await params;
  const receipt = await getReceipt(childId, receiptId);
  const { t, formatDate, formatMoney } = await getText();
  const { child, invoice } = receipt;

  const rows = [
    { label: t("receipt.number"), value: receipt.receiptNumber },
    {
      label: t("receipt.child"),
      value: child.name,
      details: [child.studentId, t("childSelector.class", { grade: child.grade, section: child.section })],
    },
    { label: t("receipt.invoice"), value: invoice.title, details: [invoice.number] },
    { label: t("receipt.date"), value: formatDate(receipt.date) },
    { label: t("receipt.method"), value: t(`fees.method.${receipt.method}`) },
  ];

  return (
    <div className="flex max-w-xl flex-col gap-(--space-4)">
      <TextLink href={`/parents/${childId}/fees`} className="self-start">
        {t("receipt.back")}
      </TextLink>
      <article data-print-area className="rounded-(--card-radius) border bg-card p-(--card-padding) shadow-sm">
        {/* On paper the portal's own label is gone, so the receipt carries one. */}
        <SampleDataBadge className="float-right hidden print:inline-flex" />
        <p className="text-muted-foreground">{receipt.schoolName}</p>
        <h1 className="text-(length:--font-size-page) font-semibold">{t("receipt.title")}</h1>
        <dl className="mt-(--space-4) divide-y border-y">
          {rows.map(({ label, value, details }) => (
            <div key={label} className="flex justify-between gap-(--space-4) py-(--space-3)">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">
                {value}
                {details?.map((detail) => (
                  <span
                    key={detail}
                    className="block text-(length:--font-size-caption) font-normal text-muted-foreground"
                  >
                    {detail}
                  </span>
                ))}
              </dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-(--space-4) py-(--space-3)">
            <dt className="font-medium">{t("receipt.amount")}</dt>
            <dd className="text-right text-(length:--font-size-page) font-semibold whitespace-nowrap tabular-nums">
              {formatMoney(receipt.amount)}
            </dd>
          </div>
        </dl>
      </article>
      <div>
        <PrintButton label={t("receipt.print")} />
      </div>
    </div>
  );
}
