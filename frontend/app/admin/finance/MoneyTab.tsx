"use client";

// The Money tab of /admin/finance: where the money is today, read only from
// Finance's GET dashboard/. The total in all accounts, this month's spending,
// approved expenses still to pay, the balance per payment method, the budget
// in force today (Finance's annual budget covering today, else the term one)
// and the budget lines that are over. No chart: Finance's own dashboard charts
// the trend. The page shell renders this only once GET approvals/ succeeded.

import { Clock, Receipt, Wallet } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/request";
import { asLocale, formatAmount, formatDay, pickLang } from "@/lib/finance-oversight";
import { useFinanceDashboard } from "@/services/finance-oversight";
import type { FinanceDashboard } from "@/types/finance-oversight";

/** A balance row, or the total row under them (DataTable has no per-row class). */
interface AccountRow {
  key: string;
  name: string;
  kind: string;
  balance: string;
  isTotal: boolean;
}

interface OverRow {
  key: string;
  budget: string;
  category: string;
  over: string;
}

/** Payment method kinds with a label under `money.kinds`. */
const ACCOUNT_KINDS = ["cash", "bank", "wallet"] as const;

function isAccountKind(kind: string): kind is (typeof ACCOUNT_KINDS)[number] {
  return (ACCOUNT_KINDS as readonly string[]).includes(kind);
}

/** A total row's text in bold. */
function cellText(text: string, isTotal: boolean): ReactNode {
  return isTotal ? <strong>{text}</strong> : text;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-(--space-4)">
      <h2 id={id} className="text-(length:--font-size-section) font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function MoneyTab() {
  const t = useTranslations("admin.financeOversight");
  const tCommon = useTranslations("common");
  const locale = asLocale(useLocale());
  const dashboard = useFinanceDashboard();

  if (dashboard.data === undefined) {
    if (dashboard.error) {
      return (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={Wallet}
            title={t("loadError.title")}
            description={t("loadError.description")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => dashboard.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      );
    }
    return <Loading />;
  }

  return <MoneyFigures data={dashboard.data} locale={locale} />;
}

function MoneyFigures({ data, locale }: { data: FinanceDashboard; locale: Locale }) {
  const t = useTranslations("admin.financeOversight.money");
  const format = useFormatter();

  // A kind Finance adds later shows as Finance sends it.
  const kindLabel = (kind: string) => (isAccountKind(kind) ? t(`kinds.${kind}`) : kind);

  const accountRows: AccountRow[] = data.accounts.map((account, index) => ({
    key: `account-${index}`,
    name: pickLang(account, locale),
    kind: kindLabel(account.kind),
    balance: formatAmount(account.balance, locale),
    isTotal: false,
  }));
  if (accountRows.length > 0) {
    accountRows.push({
      key: "total",
      name: t("totalRow"),
      kind: "",
      balance: formatAmount(data.money, locale),
      isTotal: true,
    });
  }

  const accountColumns: DataTableColumn<AccountRow>[] = [
    { key: "account", header: t("columns.account"), cell: (row) => cellText(row.name, row.isTotal), className: "min-w-40" },
    { key: "kind", header: t("columns.kind"), cell: (row) => cellText(row.kind, row.isTotal) },
    {
      key: "balance",
      header: t("columns.balance"),
      cell: (row) => cellText(row.balance, row.isTotal),
      className: "text-right tabular-nums",
    },
  ];

  const overRows: OverRow[] = data.over_budget.map((line, index) => ({
    key: `over-${index}`,
    budget: pickLang(line.budget, locale),
    category: pickLang(line.category, locale),
    over: formatAmount(line.over, locale),
  }));

  const overColumns: DataTableColumn<OverRow>[] = [
    { key: "budget", header: t("over.columns.budget"), cell: (row) => row.budget, className: "min-w-40" },
    { key: "category", header: t("over.columns.category"), cell: (row) => row.category, className: "min-w-40" },
    { key: "over", header: t("over.columns.over"), cell: (row) => row.over, className: "text-right tabular-nums" },
  ];

  const budget = data.budget;
  let budgetBlock: ReactNode;
  if (budget) {
    const planned = Number(budget.planned);
    const used = Number(budget.used);
    const share = planned > 0 && Number.isFinite(used) ? used / planned : 0;
    budgetBlock = (
      <div className="flex flex-col gap-(--space-3) rounded-(--card-radius) border bg-card p-(--card-padding)">
        <p className="font-medium tabular-nums wrap-break-word">
          {t("budget.used", {
            used: formatAmount(budget.used, locale),
            planned: formatAmount(budget.planned, locale),
            percent: format.number(share, { style: "percent" }),
          })}
        </p>
        <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-(--neutral-bg)">
          <div
            className={share > 1 ? "h-full rounded-full bg-(--warning)" : "h-full rounded-full bg-(--brand-primary)"}
            style={{ width: `${Math.min(Math.max(share, 0), 1) * 100}%` }}
          />
        </div>
        <p className="text-muted-foreground">{t("budget.hint")}</p>
      </div>
    );
  } else {
    budgetBlock = (
      <p className="rounded-(--card-radius) border bg-card p-(--card-padding) text-muted-foreground">
        {t("budget.none")}
      </p>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      <div className="flex flex-col gap-(--space-2)">
        {/* auto-fit: three across on a wide screen, one column on a phone. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-(--space-4)">
          <StatCard label={t("total")} value={Number(data.money)} icon={Wallet} />
          <StatCard label={t("spent")} value={Number(data.spent ?? 0)} icon={Receipt} />
          <StatCard label={t("toPay")} value={data.to_pay} icon={Clock} />
        </div>
        <p className="text-muted-foreground">{t("asOf", { date: formatDay(data.today, locale) })}</p>
      </div>

      <Section id="money-accounts-heading" title={t("accounts")}>
        <DataTable
          columns={accountColumns}
          rows={accountRows}
          rowKey={(row) => row.key}
          isLoading={false}
          caption={t("accounts")}
          empty={<EmptyState title={t("noAccounts")} />}
        />
      </Section>

      <Section id="money-budget-heading" title={t("budget.title")}>
        {budgetBlock}
      </Section>

      <Section id="money-over-heading" title={t("over.title")}>
        <DataTable
          columns={overColumns}
          rows={overRows}
          rowKey={(row) => row.key}
          isLoading={false}
          caption={t("over.title")}
          empty={<EmptyState title={t("over.none")} />}
        />
      </Section>
    </div>
  );
}
