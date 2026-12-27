"use client";

// Admin > Users > Audit log: every change to the school's user accounts,
// newest first, filterable by action. The filter and page number live in the
// URL (?action=&page=), like the users list.

import { ArrowLeft, ScrollText, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Suspense, useEffect } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Pagination } from "@/components/Pagination";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { readPage, useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError, DRF_PAGE_SIZE } from "@/lib/api";
import { AUDIT_ACTIONS, type AuditLabels, auditTargetName, formatChanges, isAuditAction } from "@/lib/audit-format";
import { useAuditLogs } from "@/services/admin-users";
import type { AuditLog } from "@/types/api";

const ALL = "all"; // Radix Select can't use "" as an item value; never sent to the API.

type Filters = { action: string; page: number };

function readFilters(params: URLSearchParams): Filters {
  const action = params.get("action") ?? "";
  return { action: isAuditAction(action) ? action : "", page: readPage(params) };
}

export default function AuditLogPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <AuditLogPageContent />
    </Suspense>
  );
}

function AuditLogPageContent() {
  const t = useTranslations("admin.auditLog");
  const tActions = useTranslations("audit.actions");
  const tCommon = useTranslations("common");
  const tFields = useTranslations("audit.fields");
  const tRoles = useTranslations("roles");
  const tLanguage = useTranslations("language");
  const labels: AuditLabels = {
    field: (field) => tFields(field),
    role: (role) => tRoles(role),
    language: (language) => tLanguage(language === "en" ? "english" : "burmese"),
  };
  const format = useFormatter();
  const { filters, setFilters } = useUrlFilters(readFilters);
  const { action, page } = filters;
  const logs = useAuditLogs({ action, page });

  // A page number past the end (an old link) is a 404 from DRF: go to page 1.
  const outOfRange = logs.error instanceof ApiError && logs.error.status === 404 && page > 1;
  useEffect(() => {
    if (outOfRange) {
      setFilters({ page: 1 });
    }
  }, [outOfRange, setFilters]);

  const errorStatus = logs.error instanceof ApiError ? logs.error.status : null;

  const header = (
    <div className="flex flex-col gap-(--space-4)">
      <Link
        href="/admin/users"
        className="inline-flex w-fit items-center gap-(--space-1) text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <div className="min-w-0">
        <h1 className="text-(length:--font-size-page) font-semibold">{t("title")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
      </div>
    </div>
  );

  // Signed out: app/providers.tsx is already redirecting to /login.
  if (errorStatus === 401) {
    return <Loading />;
  }

  if (errorStatus === 403) {
    return (
      <div className="flex flex-col gap-(--space-6)">
        {header}
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={ShieldAlert}
            title={t("forbidden.title")}
            description={t("forbidden.description")}
            role="alert"
          />
        </section>
      </div>
    );
  }

  const columns: DataTableColumn<AuditLog>[] = [
    {
      key: "time",
      header: t("table.time"),
      cell: (log) => (
        <time dateTime={log.created_at}>
          {format.dateTime(new Date(log.created_at), { dateStyle: "medium", timeStyle: "short" })}
        </time>
      ),
      className: "whitespace-nowrap",
    },
    {
      key: "actor",
      header: t("table.actor"),
      cell: (log) => log.actor?.full_name ?? <span aria-hidden>—</span>,
    },
    {
      key: "action",
      header: t("table.action"),
      // An action newer than this page's list shows as the API sends it.
      cell: (log) => (isAuditAction(log.action) ? tActions(log.action) : log.action),
    },
    {
      key: "target",
      header: t("table.target"),
      cell: (log) => {
        if (log.target_type !== "user") {
          return `${log.target_type} #${log.target_id}`;
        }
        return (
          <Link
            href={`/admin/users/${encodeURIComponent(log.target_id)}`}
            className="font-medium text-foreground hover:text-(--brand-primary) hover:underline"
          >
            {auditTargetName(log) ?? t("userTarget", { id: log.target_id })}
          </Link>
        );
      },
    },
    {
      key: "changes",
      header: t("table.changes"),
      cell: (log) => {
        const text = formatChanges(log.changes, labels);
        if (!text) {
          return <span aria-hidden>—</span>;
        }
        // Long edits wrap up to three lines; the full text is in the tooltip
        // (and read in full by screen readers).
        return (
          <span title={text} className="line-clamp-3 max-w-md">
            {text}
          </span>
        );
      },
      className: "min-w-64 whitespace-normal wrap-break-word text-muted-foreground",
    },
  ];

  const loadFailed = logs.isError && !logs.data && !outOfRange;

  return (
    <div className="flex flex-col gap-(--space-6)">
      {header}

      <Select value={action || ALL} onValueChange={(value) => setFilters({ action: value === ALL ? "" : value })}>
        <SelectTrigger
          aria-label={t("filters.action")}
          className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height) md:w-64"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t("filters.allActions")}</SelectItem>
          {AUDIT_ACTIONS.map((value) => (
            <SelectItem key={value} value={value}>
              {tActions(value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {loadFailed ? (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={ScrollText}
            title={t("loadError.title")}
            description={t("loadError.description")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => logs.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-(--space-4)">
          <DataTable
            columns={columns}
            rows={logs.data?.results ?? []}
            isLoading={logs.isPending || outOfRange}
            caption={t("table.caption")}
            className={logs.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}
            empty={
              <EmptyState
                icon={ScrollText}
                title={t("empty.title")}
                description={action ? t("empty.filtered") : undefined}
                action={
                  action ? (
                    <Button variant="outline" onClick={() => setFilters({ action: "" })} className="px-(--space-4)">
                      {t("filters.clear")}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {logs.data && (
            <Pagination
              page={page}
              pageSize={DRF_PAGE_SIZE}
              total={logs.data.count}
              onPageChange={(next) => setFilters({ page: next })}
              disabled={logs.isPlaceholderData}
            />
          )}
        </div>
      )}
    </div>
  );
}
