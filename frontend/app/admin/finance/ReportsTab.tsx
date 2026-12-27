"use client";

// The Reports tab of /admin/finance: Finance's four reports (income and
// expense, cash flow, trial balance, budget and actual) for chosen dates, as a
// table built from the report's own columns, rows and totals, and the same
// report as an Excel file. The report and dates live in the URL
// (?tab=reports&report=budget&start=..&end=..), read by the page's one reader,
// so changing them keeps the other tabs' keys. The default dates are the first
// of this month to today in Asia/Yangon (Finance's own "today"), not the
// browser's time zone. The page shell renders this only once GET approvals/
// succeeded.

import { FileSpreadsheet, FileWarning } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";

import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { FormInput } from "@/components/FormInput";
import { Loading } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useUrlFilters } from "@/hooks/use-url-filters";
import {
  asLocale,
  buildReportTable,
  defaultReportRange,
  financeErrorMessage,
  pickLang,
  readFinanceFilters,
  REPORT_LABEL_KEYS,
  REPORT_NAMES,
  reportFileUrl,
  type ReportTable,
  yangonToday,
} from "@/lib/finance-oversight";
import { useFinanceReport } from "@/services/finance-oversight";
import type { ReportName } from "@/types/finance-oversight";

function isReportName(value: string): value is ReportName {
  return (REPORT_NAMES as readonly string[]).includes(value);
}

type TableRow = ReportTable["rows"][number];

/** A total row's text in bold (DataTable has no per-row class). */
function cellText(text: string, isTotal: boolean): ReactNode {
  return isTotal ? <strong>{text}</strong> : text;
}

export function ReportsTab() {
  const t = useTranslations("admin.financeOversight");
  const tCommon = useTranslations("common");
  const locale = asLocale(useLocale());
  const selectId = useId();
  const { filters, setFilters } = useUrlFilters(readFinanceFilters);

  const name: ReportName = filters.report || "income";
  const fallback = defaultReportRange(yangonToday());
  const start = filters.start || fallback.start;
  const end = filters.end || fallback.end;
  // Both are YYYY-MM-DD, so text order is date order.
  const valid = start <= end;

  const report = useFinanceReport({ name, start, end }, valid);

  // Keep the Approvals tab's page: useUrlFilters resets it unless `page` is passed.
  function chooseReport(value: string) {
    if (isReportName(value)) setFilters({ report: value === "income" ? "" : value, page: filters.page });
  }

  let content: ReactNode = null;
  if (valid) {
    if (report.data === undefined) {
      content = report.error ? (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={FileWarning}
            title={financeErrorMessage(report.error, locale) ?? t("genericError")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => report.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      ) : (
        <Loading />
      );
    } else {
      const table = buildReportTable(report.data, locale, t("reports.total"));
      const columns: DataTableColumn<TableRow>[] = table.headers.map((header, index) => ({
        key: header.key,
        header: header.label,
        cell: (row) => cellText(row.cells[index] ?? "", row.isTotal),
        className: header.numeric ? "text-right tabular-nums" : undefined,
      }));
      content = (
        // While other dates load, the last report stays on screen (keepPreviousData).
        <div aria-busy={report.isPlaceholderData || undefined} className="flex min-w-0 flex-col gap-(--space-4)">
          {table.rows.length === 0 ? (
            <section className="rounded-(--card-radius) border bg-card">
              <EmptyState icon={FileSpreadsheet} title={t("reports.empty")} role="status" />
            </section>
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={table.rows}
                rowKey={(row) => row.key}
                isLoading={false}
                caption={pickLang(report.data.title, locale)}
                empty={null}
              />
              {table.summary && (
                <dl className="flex flex-wrap items-baseline justify-between gap-(--space-2) rounded-(--card-radius) border bg-card px-(--space-4) py-(--space-3)">
                  <dt className="font-medium wrap-break-word">{table.summary.label}</dt>
                  <dd className="font-semibold tabular-nums">{t("amountKs", { amount: table.summary.amount })}</dd>
                </dl>
              )}
            </>
          )}
        </div>
      );
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      <div className="flex flex-col gap-(--space-4) sm:flex-row sm:flex-wrap sm:items-start">
        <div className="flex flex-col gap-(--space-2) sm:w-56">
          <Label htmlFor={selectId}>{t("reports.report")}</Label>
          <select
            id={selectId}
            value={name}
            onChange={(event) => chooseReport(event.target.value)}
            className={nativeSelectClassName}
          >
            {REPORT_NAMES.map((value) => (
              <option key={value} value={value}>
                {t(`reports.names.${REPORT_LABEL_KEYS[value]}`)}
              </option>
            ))}
          </select>
        </div>
        <FormInput
          type="date"
          label={t("reports.start")}
          value={start}
          onChange={(event) => setFilters({ start: event.target.value, page: filters.page })}
          containerClassName="sm:w-44"
        />
        <FormInput
          type="date"
          label={t("reports.end")}
          value={end}
          onChange={(event) => setFilters({ end: event.target.value, page: filters.page })}
          error={valid ? undefined : t("reports.endBeforeStart")}
          containerClassName="sm:w-44"
        />
        {/* A failed report with nothing on screen has no file to download either. */}
        {valid && !(report.error && !report.data) && (
          // Fields without an error are all label + input high, so this lines up with the inputs.
          <Button variant="outline" asChild className="self-start px-(--space-4) sm:self-end">
            <a href={reportFileUrl(name, start, end, locale)} download>
              <FileSpreadsheet aria-hidden />
              {t("reports.download")}
            </a>
          </Button>
        )}
      </div>

      {name === "trial-balance" && <p className="text-muted-foreground">{t("reports.trialBalanceHint")}</p>}

      {content}
    </div>
  );
}
