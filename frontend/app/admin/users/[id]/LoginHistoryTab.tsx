"use client";

// The Login history tab: the user's sign-in attempts, newest first, a page at
// a time. Mounted only while the tab is open, so it loads on first view.

import { History } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { DRF_PAGE_SIZE } from "@/lib/api";
import { useLoginHistory } from "@/services/admin-users";
import type { LoginEvent } from "@/types/api";

export function LoginHistoryTab({ userId }: { userId: number }) {
  const t = useTranslations("admin.users.detail.history");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const [page, setPage] = useState(1);
  const history = useLoginHistory(userId, page);

  if (history.isError && !history.data) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState
          icon={History}
          title={t("loadError")}
          role="alert"
          action={
            <Button variant="outline" onClick={() => history.refetch()} className="px-(--space-4)">
              {tCommon("retry")}
            </Button>
          }
        />
      </section>
    );
  }

  const columns: DataTableColumn<LoginEvent>[] = [
    {
      key: "time",
      header: t("time"),
      cell: (event) => (
        <time dateTime={event.created_at}>
          {format.dateTime(new Date(event.created_at), { dateStyle: "medium", timeStyle: "short" })}
        </time>
      ),
      className: "whitespace-nowrap",
    },
    {
      key: "result",
      header: t("result"),
      cell: (event) =>
        event.success ? <ToneBadge tone="success">{t("success")}</ToneBadge> : <ToneBadge tone="error">{t("failed")}</ToneBadge>,
    },
    {
      key: "ip",
      header: t("ip"),
      cell: (event) => event.ip_address || <span aria-hidden>—</span>,
      className: "whitespace-nowrap text-muted-foreground",
    },
    {
      key: "browser",
      header: t("browser"),
      // User-agent strings are long: wrap them in a wide column; the table
      // scrolls sideways inside its box on phones.
      cell: (event) => event.user_agent || <span aria-hidden>—</span>,
      className: "min-w-64 whitespace-normal wrap-break-word text-muted-foreground",
    },
  ];

  return (
    <div className="flex flex-col gap-(--space-4)">
      <DataTable
        columns={columns}
        rows={history.data?.results ?? []}
        isLoading={history.isPending}
        caption={t("caption")}
        className={history.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}
        empty={<EmptyState icon={History} title={t("empty")} />}
      />
      {history.data && (
        <Pagination
          page={page}
          pageSize={DRF_PAGE_SIZE}
          total={history.data.count}
          onPageChange={setPage}
          disabled={history.isPlaceholderData}
        />
      )}
    </div>
  );
}
