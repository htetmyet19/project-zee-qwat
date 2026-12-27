import { CircleAlert, Info, Wallet } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

import { Card, StatCard } from "../../_components/Card";
import { InvoiceBadges } from "../../_components/StatusBadge";
import { SubmittedNotice } from "../../_components/SubmittedNotice";
import { SubmittedPayments } from "../../_components/SubmittedPayments";
import { TextLink } from "../../_components/TextLink";
import { getFees } from "../../_lib/data";
import { getText, useText } from "../../_lib/format";
import { availableFor, getAccounts, getPayments, paymentsAreOpen, waitingFor } from "../../_lib/payments";
import type { FeesData, InvoiceView } from "../../_lib/types";

export default async function FeesPage({ params, searchParams }: PageProps<"/parents/[childId]/fees">) {
  const { childId } = await params;
  const { submitted } = await searchParams;
  const { summary, invoices, payments } = await getFees(childId);
  const canSubmit = paymentsAreOpen();
  const sent = await getPayments(childId);
  const { t, formatDate, formatMoney } = await getText();

  return (
    <div className="flex flex-col gap-(--space-6)">
      <h1 className="text-(length:--font-size-page) font-semibold">{t("fees.title")}</h1>
      {sent.some((payment) => payment.id === submitted && payment.status === "pending") && <SubmittedNotice />}
      <div className="grid gap-(--space-4) @md:grid-cols-2">
        <StatCard icon={Wallet} title={t("fees.balance")} value={formatMoney(summary.balance)}>
          {summary.balance === 0
            ? t("dashboard.fees.clear")
            : summary.nextDueDate && t("fees.nextDue", { date: formatDate(summary.nextDueDate) })}
        </StatCard>
        <StatCard icon={CircleAlert} title={t("fees.overdueTotal")} value={formatMoney(summary.overdue)}>
          {summary.overdue === 0 && t("fees.nothingOverdue")}
        </StatCard>
      </div>
      {canSubmit && (
        <p className="flex items-start gap-(--space-2) rounded-(--card-radius) bg-(--info-bg) px-(--space-4) py-(--space-3) text-(--info)">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("fees.note")}
        </p>
      )}
      <Card title={t("fees.invoices")}>
        {invoices.length > 0 ? (
          <ul className="divide-y">
            {invoices.map((invoice) => (
              <InvoiceRow
                key={invoice.id}
                childId={childId}
                invoice={invoice}
                waiting={waitingFor(invoice.id, sent)}
                canPay={canSubmit && availableFor(invoice, sent) > 0}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("fees.noInvoices")}</p>
        )}
      </Card>
      {canSubmit && (
        <SubmittedPayments childId={childId} payments={sent} invoices={invoices} accounts={await getAccounts()} />
      )}
      <PaymentsCard childId={childId} payments={payments} />
    </div>
  );
}

function InvoiceRow({
  childId,
  invoice,
  waiting,
  canPay,
}: {
  childId: string;
  invoice: InvoiceView;
  waiting: number;
  canPay: boolean;
}) {
  const { t, formatDate, formatMoney } = useText();

  return (
    <li className="flex flex-col gap-(--space-3) py-(--space-4) first:pt-0 last:pb-0 @2xl:flex-row @2xl:items-center @2xl:justify-between">
      <div className="flex min-w-0 flex-col gap-(--space-1)">
        <p className="font-medium">{invoice.title}</p>
        <p className="text-(length:--font-size-caption) text-muted-foreground">{invoice.number}</p>
        <InvoiceBadges invoice={invoice} />
        <p className={invoice.overdue ? "text-(--error)" : "text-muted-foreground"}>
          {t(invoice.overdue ? "fees.wasDue" : "fees.due", { date: formatDate(invoice.dueDate) })}
        </p>
        {waiting > 0 && (
          <p className="text-(--warning)">{t("fees.waiting", { amount: formatMoney(waiting) })}</p>
        )}
      </div>
      {/* Label beside value on a phone; three columns when there is room. */}
      <dl className="flex shrink-0 flex-col gap-(--space-1) @2xl:ml-auto @2xl:grid @2xl:grid-cols-3 @2xl:gap-(--space-6) @2xl:text-right">
        {(["amount", "paid", "remaining"] as const).map((key) => (
          <div key={key} className="flex justify-between gap-(--space-3) @2xl:block @2xl:min-w-28">
            <dt className="text-muted-foreground">{t(`fees.${key}`)}</dt>
            <dd className={key === "remaining" ? "font-semibold tabular-nums" : "tabular-nums"}>
              {formatMoney(invoice[key])}
            </dd>
          </div>
        ))}
      </dl>
      {/* Keeps its width without a button, so the amounts stay in line. */}
      <div className="flex shrink-0 justify-end empty:hidden @2xl:w-28 @2xl:empty:flex">
        {canPay && (
          <Button asChild>
            <Link
              href={`/parents/${childId}/fees/pay/${invoice.id}`}
              aria-label={t("fees.payInvoice", { title: invoice.title })}
            >
              {t("fees.pay")}
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}

function PaymentsCard({ childId, payments }: { childId: string; payments: FeesData["payments"] }) {
  const { t, formatDate, formatMoney } = useText();

  return (
    <Card title={t("fees.payments")}>
      {payments.length > 0 ? (
        <ul className="divide-y">
          {payments.map((payment) => (
            <li
              key={payment.id}
              className="flex flex-wrap items-center justify-between gap-x-(--space-4) gap-y-(--space-1) py-(--space-3) first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="font-medium tabular-nums">{formatMoney(payment.amount)}</p>
                <p>{payment.invoiceTitle}</p>
                <p className="text-muted-foreground">
                  {t("fees.paidOn", { date: formatDate(payment.date), method: t(`fees.method.${payment.method}`) })}
                </p>
              </div>
              <TextLink href={`/parents/${childId}/fees/receipts/${payment.id}`}>
                {t("fees.receipt", { number: payment.receiptNumber })}
              </TextLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("fees.noPayments")}</p>
      )}
    </Card>
  );
}
