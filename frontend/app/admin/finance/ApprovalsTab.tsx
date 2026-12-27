"use client";

// The Approvals tab of /admin/finance: what Finance has waiting, newest first
// (the API's order), with a type filter kept in the URL (?kind=expense). A row
// opens the decision dialog. The page shell renders this tab only once
// GET approvals/ succeeded, and shares that one query with it.
//
// The type filter offers every kind in the list, including ones Admin doesn't
// know yet (named by Finance's title). After a decision the row leaves the
// list, so focus returns to the filter and a status line says what happened.

import { Inbox } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useUrlFilters } from "@/hooks/use-url-filters";
import {
  asLocale,
  countWaiting,
  formatAmount,
  formatDateTime,
  isKnownKind,
  kindLabel,
  kindOptions,
  pickLang,
  readFinanceFilters,
} from "@/lib/finance-oversight";
import { useFinanceApprovals } from "@/services/finance-oversight";
import type { ApprovalRow } from "@/types/finance-oversight";

import { DecisionModal } from "./DecisionModal";

export function ApprovalsTab() {
  const t = useTranslations("admin.financeOversight");
  const locale = asLocale(useLocale());
  const { filters, setFilters } = useUrlFilters(readFinanceFilters);
  const approvals = useFinanceApprovals();
  const [selected, setSelected] = useState<ApprovalRow | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const typeRef = useRef<HTMLSelectElement>(null);
  const typeId = useId();

  const rows = approvals.data ?? [];
  const visible = filters.kind ? rows.filter((item) => item.kind === filters.kind) : rows;
  const options = kindOptions(rows, locale);
  // A kind from the URL with nothing waiting (a shared link, or its last row
  // was just decided) stays selected, so the empty message matches the filter.
  // A kind Admin knows keeps its translated name; only an unknown one shows its raw value.
  if (filters.kind && !options.some((option) => option.value === filters.kind)) {
    const label = isKnownKind(filters.kind) ? t(`approvals.kinds.${filters.kind}`) : filters.kind;
    options.push({ value: filters.kind, label });
  }
  const { capped } = countWaiting(rows);

  const requestLabel = (item: ApprovalRow) =>
    t("approvals.requestLabel", { type: kindLabel(item, locale), subject: pickLang(item.subject, locale) });

  const columns: DataTableColumn<ApprovalRow>[] = [
    {
      key: "request",
      header: t("approvals.columns.request"),
      cell: (item) => (
        <div className="flex flex-wrap items-center gap-(--space-2)">
          <span className="font-medium">{requestLabel(item)}</span>
          {item.needs === "admin" && <ToneBadge tone="warning">{t("approvals.needsYou")}</ToneBadge>}
        </div>
      ),
      className: "min-w-56 whitespace-normal",
    },
    {
      key: "amount",
      header: t("approvals.columns.amount"),
      cell: (item) => formatAmount(item.amount, locale),
      className: "text-right tabular-nums",
    },
    { key: "by", header: t("approvals.columns.by"), cell: (item) => pickLang(item.by, locale) || "—" },
    { key: "at", header: t("approvals.columns.at"), cell: (item) => formatDateTime(item.at, locale) },
  ];

  const empty = filters.kind ? (
    <EmptyState
      icon={Inbox}
      title={t("approvals.emptyFiltered")}
      action={
        <Button variant="outline" onClick={() => setFilters({ kind: "" })} className="px-(--space-4)">
          {t("approvals.showAll")}
        </Button>
      }
    />
  ) : (
    <EmptyState icon={Inbox} title={t("approvals.empty.title")} description={t("approvals.empty.description")} />
  );

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-(--space-2) sm:w-64">
          <Label htmlFor={typeId}>{t("approvals.typeFilter")}</Label>
          <select
            id={typeId}
            ref={typeRef}
            value={filters.kind}
            onChange={(event) => setFilters({ kind: event.target.value })}
            className={nativeSelectClassName}
          >
            <option value="">{t("approvals.allTypes")}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <p role="status" className="text-(--success) sm:text-right">
          {announcement}
        </p>
      </div>

      <DataTable
        columns={columns}
        rows={visible}
        isLoading={approvals.isPending}
        empty={empty}
        onRowClick={(item) => setSelected(item)}
        rowKey={(item) => `${item.kind}-${item.id}`}
        caption={t("approvals.caption")}
      />

      {capped && <p className="text-muted-foreground">{t("approvals.capped")}</p>}

      <DecisionModal
        row={selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onDecided={({ decision, label }) =>
          setAnnouncement(t(decision === "approve" ? "approvals.approved" : "approvals.rejected", { item: label }))
        }
        returnFocusTo={typeRef}
      />
    </div>
  );
}
