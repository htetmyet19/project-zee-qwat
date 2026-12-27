import { useLocale } from "next-intl";

import { useText } from "../_lib/format";
import { availableFor } from "../_lib/payments";
import type { InvoiceView, MoneyAccount, SubmittedPayment } from "../_lib/types";

import { Card } from "./Card";
import { PaymentStatusBadge } from "./StatusBadge";
import { TextLink } from "./TextLink";

export function SubmittedPayments({
  childId,
  payments,
  invoices,
  accounts,
}: {
  childId: string;
  payments: SubmittedPayment[];
  invoices: InvoiceView[];
  accounts: MoneyAccount[];
}) {
  const { t, formatDate, formatMoney } = useText();
  const locale = useLocale();

  return (
    <Card title={t("submitted.title")}>
      {payments.length > 0 ? (
        <ul className="divide-y">
          {payments.map((payment) => {
            const invoice = invoices.find((item) => item.id === payment.requested[0].invoice);
            const account = accounts.find((item) => item.id === payment.account);
            return (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-x-(--space-4) gap-y-(--space-2) py-(--space-3) first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col items-start gap-(--space-1)">
                  <p className="font-medium tabular-nums">{formatMoney(payment.amount)}</p>
                  <PaymentStatusBadge status={payment.status} />
                  <p>{invoice?.title}</p>
                  <p className="text-muted-foreground">
                    {t("fees.paidOn", {
                      date: formatDate(payment.date),
                      method: (locale === "my" ? account?.name_my : account?.name_en) ?? "",
                    })}
                  </p>
                  <p className="wrap-anywhere text-muted-foreground">
                    {t("submitted.reference", { reference: payment.reference })}
                  </p>
                  {payment.note && <p>{t("submitted.reason", { note: payment.note })}</p>}
                </div>
                {payment.status === "posted" && payment.receipt && (
                  <TextLink href={`/parents/${childId}/fees/receipts/${payment.receipt.id}`}>
                    {t("fees.receipt", { number: payment.receipt.number })}
                  </TextLink>
                )}
                {payment.status === "rejected" && invoice && availableFor(invoice, payments) > 0 && (
                  <TextLink href={`/parents/${childId}/fees/pay/${invoice.id}?from=${payment.id}`}>
                    {t("submitted.again")}
                  </TextLink>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("submitted.empty")}</p>
      )}
      <p className="mt-(--space-4) text-(length:--font-size-caption) text-muted-foreground">{t("submitted.demo")}</p>
    </Card>
  );
}
