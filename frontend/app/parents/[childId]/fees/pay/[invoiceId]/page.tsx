import { randomUUID } from "node:crypto";

import { CircleAlert } from "lucide-react";

import { Card } from "../../../../_components/Card";
import { PaymentForm } from "../../../../_components/PaymentForm";
import { TextLink } from "../../../../_components/TextLink";
import { getText } from "../../../../_lib/format";
import { getAccounts, getInvoiceToPay, getPayments } from "../../../../_lib/payments";
import type { PaymentDraft } from "../../../../_lib/types";

const EMPTY: PaymentDraft = {
  account: "",
  amount: "",
  date: "",
  reference: "",
  payer_name: "",
  payer_phone: "",
  payer_note: "",
};

export default async function PayInvoicePage({
  params,
  searchParams,
}: PageProps<"/parents/[childId]/fees/pay/[invoiceId]">) {
  const { childId, invoiceId } = await params;
  const { from } = await searchParams;
  const { invoice, waiting, available, today } = await getInvoiceToPay(childId, invoiceId);
  const { t, formatMoney } = await getText();
  // "Submit again" starts from the payment that Finance didn't accept.
  const rejected = (await getPayments(childId)).find(
    (payment) => payment.id === from && payment.status === "rejected" && payment.requested[0].invoice === invoice.id,
  );

  return (
    <div className="flex max-w-3xl flex-col gap-(--space-4)">
      <TextLink href={`/parents/${childId}/fees`} className="self-start">
        {t("receipt.back")}
      </TextLink>
      <h1 className="text-(length:--font-size-page) font-semibold">{t("pay.title")}</h1>
      <Card title={invoice.title}>
        <p className="text-(length:--font-size-caption) text-muted-foreground">{invoice.number}</p>
        <dl className="mt-(--space-3) flex flex-col gap-(--space-1)">
          <Amount label={t("fees.remaining")} value={formatMoney(invoice.remaining)} />
          {waiting > 0 && <Amount label={t("submitted.status.pending")} value={formatMoney(waiting)} />}
          {available > 0 && <Amount label={t("pay.upTo")} value={formatMoney(available)} strong />}
        </dl>
        {available === 0 && (
          <p className="mt-(--space-3) font-medium">{t(invoice.remaining === 0 ? "pay.paid" : "pay.allWaiting")}</p>
        )}
      </Card>
      {available > 0 && rejected && (
        <div className="flex items-start gap-(--space-3) rounded-(--card-radius) bg-(--error-bg) px-(--space-4) py-(--space-3) text-(--error)">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">{t("pay.rejected")}</p>
            <p>{t("submitted.reason", { note: rejected.note })}</p>
          </div>
        </div>
      )}
      {available > 0 && (
        <PaymentForm
          childId={childId}
          invoiceId={invoice.id}
          invoiceTitle={invoice.title}
          requestKey={randomUUID()}
          accounts={await getAccounts()}
          available={available}
          today={today}
          initial={
            rejected
              ? {
                  account: rejected.account,
                  amount: String(Math.min(rejected.amount, available)),
                  date: rejected.date,
                  reference: rejected.reference,
                  payer_name: rejected.payer_name,
                  payer_phone: rejected.payer_phone,
                  payer_note: rejected.payer_note,
                }
              : EMPTY
          }
        />
      )}
    </div>
  );
}

function Amount({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-(--space-4)">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={strong ? "shrink-0 font-semibold tabular-nums" : "shrink-0 tabular-nums"}>{value}</dd>
    </div>
  );
}
