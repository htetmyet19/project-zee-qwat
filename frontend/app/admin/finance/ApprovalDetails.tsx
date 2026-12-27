"use client";

// The facts of one request, as Finance's detail endpoint sends them: one small
// view per kind Admin knows (expense, budget, cash closing, journal entry,
// settings). Display only: the budget total is added up here for reading, and
// no Finance rule is re-checked. Kinds Admin doesn't know never get here (the
// decision dialog shows the list row's facts for them).

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { ToneBadge } from "@/components/StatusBadge";
import { localName } from "@/lib/academic-helpers";
import { asLocale, evidenceUrl, formatAmount, formatDay, type KnownKind, pickLang } from "@/lib/finance-oversight";
import type {
  ApprovalDetailMap,
  BudgetDetail,
  ExpenseDetail,
  JournalDetail,
  Money,
  ReconciliationDetail,
  SettingsDetail,
} from "@/types/finance-oversight";

const EXPENSE_KINDS = ["purchase", "expense", "petty_cash"] as const;
const BUDGET_KINDS = ["annual", "term", "event"] as const;

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

/** A list of label / value pairs; on phones each value sits under its label. */
export function Facts({ children }: { children: ReactNode }) {
  return <dl className="flex flex-col gap-(--space-2)">{children}</dl>;
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-(--space-4)">
      <dt className="shrink-0 text-muted-foreground sm:w-40">{label}</dt>
      <dd className="min-w-0 wrap-break-word">{children}</dd>
    </div>
  );
}

/** A long table scrolls inside its own box, not the dialog. */
function LinesTable<T extends { id: number }>({
  columns,
  rows,
  caption,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  caption?: string;
}) {
  return (
    <div className="max-h-64 overflow-y-auto rounded-(--card-radius)">
      <DataTable
        columns={columns}
        rows={rows}
        isLoading={false}
        empty={<p className="px-(--space-4) py-(--space-3) text-muted-foreground">—</p>}
        caption={caption}
      />
    </div>
  );
}

function useMoney() {
  const t = useTranslations("admin.financeOversight");
  const locale = asLocale(useLocale());
  return {
    locale,
    /** "260,000 Ks"; "—" for no value. */
    ks: (value: Money | null | undefined) => {
      const amount = formatAmount(value, locale);
      return amount === "—" ? amount : t("amountKs", { amount });
    },
  };
}

export function ApprovalDetails({
  kind,
  id,
  data,
}: {
  kind: KnownKind;
  id: number;
  data: ApprovalDetailMap[KnownKind];
}) {
  // The detail query returns the union of the known shapes; the row's kind says which.
  switch (kind) {
    case "expense":
      return <ExpenseFacts id={id} data={data as ExpenseDetail} />;
    case "budget":
      return <BudgetFacts data={data as BudgetDetail} />;
    case "reconciliation":
      return <ReconciliationFacts data={data as ReconciliationDetail} />;
    case "journal":
      return <JournalFacts data={data as JournalDetail} />;
    case "settings":
      return <SettingsFacts data={data as SettingsDetail} />;
  }
}

function ExpenseFacts({ id, data }: { id: number; data: ExpenseDetail }) {
  const t = useTranslations("admin.financeOversight");
  const { locale, ks } = useMoney();
  return (
    <div className="flex flex-col gap-(--space-3)">
      <Facts>
        <Fact label={t("details.number")}>{data.number}</Fact>
        <Fact label={t("details.kind")}>
          {isOneOf(EXPENSE_KINDS, data.kind) ? t(`details.expenseKinds.${data.kind}`) : data.kind}
        </Fact>
        <Fact label={t("details.category")}>{pickLang(data.category, locale) || "—"}</Fact>
        <Fact label={t("details.supplier")}>{pickLang(data.supplier, locale) || "—"}</Fact>
        <Fact label={t("details.date")}>{formatDay(data.date, locale)}</Fact>
        <Fact label={t("details.description")}>{data.description.trim() ? data.description : "—"}</Fact>
        <Fact label={t("decision.facts.amount")}>{ks(data.amount)}</Fact>
        {data.event_budget && <Fact label={t("details.eventBudget")}>{pickLang(data.event_budget, locale)}</Fact>}
      </Facts>
      {(data.over_budget || data.evidence) && (
        <div className="flex flex-wrap items-center gap-(--space-3)">
          {data.over_budget && <ToneBadge tone="warning">{t("details.overBudget")}</ToneBadge>}
          {data.evidence && (
            <a
              href={evidenceUrl(id)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-(--brand-primary) underline underline-offset-4 hover:text-(--brand-hover)"
            >
              {t("details.receipt")}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function BudgetFacts({ data }: { data: BudgetDetail }) {
  const t = useTranslations("admin.financeOversight");
  const { locale, ks } = useMoney();
  const total = data.lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const columns: DataTableColumn<BudgetDetail["lines"][number]>[] = [
    { key: "category", header: t("details.category"), cell: (line) => pickLang(line.category, locale), className: "min-w-40" },
    {
      key: "amount",
      header: t("details.planned"),
      cell: (line) => formatAmount(line.amount, locale),
      className: "text-right tabular-nums",
    },
  ];
  return (
    <div className="flex flex-col gap-(--space-3)">
      <Facts>
        <Fact label={t("details.name")}>{localName(data.name_en, data.name_my, locale)}</Fact>
        <Fact label={t("details.kind")}>
          {isOneOf(BUDGET_KINDS, data.kind) ? t(`details.budgetKinds.${data.kind}`) : data.kind}
        </Fact>
        <Fact label={t("details.dates")}>
          {t("details.dateRange", { start: formatDay(data.start, locale), end: formatDay(data.end, locale) })}
        </Fact>
        {data.revises && <Fact label={t("details.revises")}>{pickLang(data.revises, locale)}</Fact>}
      </Facts>
      <h3 className="font-medium">{t("details.lines")}</h3>
      <LinesTable columns={columns} rows={data.lines} caption={t("details.lines")} />
      <Facts>
        <Fact label={t("details.totalPlanned")}>
          <span className="font-medium tabular-nums">{ks(total)}</span>
        </Fact>
      </Facts>
    </div>
  );
}

function ReconciliationFacts({ data }: { data: ReconciliationDetail }) {
  const t = useTranslations("admin.financeOversight");
  const { locale, ks } = useMoney();
  return (
    <Facts>
      <Fact label={t("details.moneyAccount")}>{pickLang(data.account, locale) || "—"}</Fact>
      <Fact label={t("details.date")}>{formatDay(data.date, locale)}</Fact>
      <Fact label={t("details.counted")}>{ks(data.counted)}</Fact>
      <Fact label={t("details.expected")}>{ks(data.expected)}</Fact>
      <Fact label={t("details.difference")}>{ks(data.difference)}</Fact>
      <Fact label={t("details.note")}>{data.note.trim() ? data.note : "—"}</Fact>
    </Facts>
  );
}

function JournalFacts({ data }: { data: JournalDetail }) {
  const t = useTranslations("admin.financeOversight");
  const { locale } = useMoney();
  // A zero side of a journal line is left blank, as on paper.
  const side = (value: Money) => (Number(value) === 0 ? "" : formatAmount(value, locale));
  const columns: DataTableColumn<JournalDetail["lines"][number]>[] = [
    {
      key: "account",
      header: t("details.ledgerAccount"),
      cell: (line) => [line.account.code, pickLang(line.account, locale)].filter(Boolean).join(" "),
      className: "min-w-40",
    },
    { key: "debit", header: t("details.debit"), cell: (line) => side(line.debit), className: "text-right tabular-nums" },
    { key: "credit", header: t("details.credit"), cell: (line) => side(line.credit), className: "text-right tabular-nums" },
  ];
  return (
    <div className="flex flex-col gap-(--space-3)">
      <Facts>
        <Fact label={t("details.date")}>{formatDay(data.date, locale)}</Fact>
        <Fact label={t("details.memo")}>{data.memo.trim() ? data.memo : "—"}</Fact>
        {data.number && <Fact label={t("details.number")}>{data.number}</Fact>}
      </Facts>
      <LinesTable columns={columns} rows={data.lines} />
    </div>
  );
}

function SettingsFacts({ data }: { data: SettingsDetail }) {
  const t = useTranslations("admin.financeOversight");
  const { locale, ks } = useMoney();
  return (
    <Facts>
      <Fact label={t("details.effectiveFrom")}>{formatDay(data.effective_from, locale)}</Fact>
      <Fact label={t("details.expenseLimit")}>{ks(data.expense_limit)}</Fact>
      <Fact label={t("details.refundLimit")}>{ks(data.refund_limit)}</Fact>
      <Fact label={t("details.discountAmountLimit")}>{formatAmount(data.discount_amount_limit, locale)}</Fact>
      <Fact label={t("details.discountPercentLimit")}>{formatAmount(data.discount_percent_limit, locale)}</Fact>
      <Fact label={t("details.rounding")}>{ks(data.rounding)}</Fact>
      <Fact label={t("details.invoicePrefix")}>{data.invoice_prefix || "—"}</Fact>
      <Fact label={t("details.receiptPrefix")}>{data.receipt_prefix || "—"}</Fact>
    </Facts>
  );
}
