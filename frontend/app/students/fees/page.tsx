"use client";

import { useTranslations } from "next-intl";

import { Card, PageHeader, QueryView, Row, Rows, SampleNotice, StatusBadge, useDisplay } from "../_components/ui";
import { todayInYangon } from "../_lib/dates";
import { useInvoices, usePayments } from "../_lib/services";
import { balanceOf, feeTotals, invoiceStatus } from "../_lib/summaries";

export default function FeesPage() {
  const t = useTranslations("students.fees");
  const show = useDisplay();
  const invoices = useInvoices();
  const payments = usePayments();
  const today = todayInYangon();

  return (
    <>
      <PageHeader page="fees" />
      <SampleNotice />
      <Card title={t("balance")}>
        <QueryView query={invoices}>
          {(all) => {
            const { balance, overdue } = feeTotals(all, today);
            return (
              <>
                <p className="text-3xl font-semibold tabular-nums">{show.money(balance)}</p>
                {overdue > 0 && (
                  <p className="mt-(--space-2) font-medium text-(--error)">{t("overdue", { amount: show.money(overdue) })}</p>
                )}
                {balance === 0 && <p className="mt-(--space-2) text-(--success)">{t("allPaid")}</p>}
              </>
            );
          }}
        </QueryView>
      </Card>
      {invoices.data?.some((invoice) => balanceOf(invoice) > 0) && (
        <Card title={t("toPay")}>
          <Rows>
            {invoices.data
              .filter((invoice) => balanceOf(invoice) > 0)
              .map((invoice) => (
                <Row
                  key={invoice.id}
                  title={`${show.text(invoice.title)}: ${show.money(balanceOf(invoice))}`}
                  detail={
                    <>
                      <p>{t("due", { date: show.date(invoice.due_date) })}</p>
                      {invoice.paid > 0 && (
                        <p>{t("part", { paid: show.money(invoice.paid), amount: show.money(invoice.amount) })}</p>
                      )}
                      <p className="text-(length:--font-size-caption)">{invoice.number}</p>
                    </>
                  }
                  trailing={<StatusBadge status={invoiceStatus(invoice, today)} />}
                />
              ))}
          </Rows>
        </Card>
      )}
      <Card title={t("howTitle")}>
        <ul className="flex list-disc flex-col gap-(--space-2) pl-(--space-6)">
          {(["how1", "how2", "how3"] as const).map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
      </Card>
      <Card title={t("receipts")}>
        <QueryView query={payments} isEmpty={(all) => all.length === 0}>
          {(all) => (
            <Rows>
              {all.map((payment) => (
                <Row
                  key={payment.id}
                  title={show.text(payment.title)}
                  detail={
                    <>
                      <p>
                        {show.date(payment.paid_on)} · {t(`method.${payment.method}`)}
                      </p>
                      <p className="text-(length:--font-size-caption)">{t("receiptNo", { number: payment.receipt_number })}</p>
                    </>
                  }
                  trailing={<span className="font-medium tabular-nums">{show.money(payment.amount)}</span>}
                />
              ))}
            </Rows>
          )}
        </QueryView>
      </Card>
    </>
  );
}
