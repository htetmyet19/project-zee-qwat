"use client";

// Academics > Years: the school's academic years, newest first, with Edit,
// Terms, Set as current (not on the current year) and Delete per year.

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { DeleteRecordModal } from "@/components/academics/DeleteRecordModal";
import { FormAlert, useAcademicText } from "@/components/academics/form-errors";
import { SetupEmptyState } from "@/components/academics/SetupEmptyState";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { useDeleteRecord, useSetCurrentYear } from "@/services/academics";
import type { AcademicYear } from "@/types/api";

import { TermsModal } from "./TermsModal";
import { YearFormModal } from "./YearFormModal";

export interface YearsTabProps {
  years: AcademicYear[];
  isLoading: boolean;
}

export function YearsTab({ years, isLoading }: YearsTabProps) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const format = useFormatter();
  const text = useAcademicText();
  const setCurrent = useSetCurrentYear();
  const deleteYear = useDeleteRecord("academic-years");
  // Set as current and Delete remove the button that opened them: once done, focus "Add year".
  const addRef = useRef<HTMLButtonElement>(null);

  // Bumping a key remounts the modal, so each opening starts fresh.
  const [yearForm, setYearForm] = useState<{ open: boolean; year?: AcademicYear; key: number }>({ open: false, key: 0 });
  const [terms, setTerms] = useState<{ open: boolean; year?: AcademicYear; key: number }>({ open: false, key: 0 });
  // The year stays set while a dialog closes, so its text doesn't blank out mid-animation.
  const [confirmCurrent, setConfirmCurrent] = useState<{ open: boolean; year?: AcademicYear; done?: boolean }>({
    open: false,
  });
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ open: boolean; year?: AcademicYear }>({ open: false });

  function name(year: AcademicYear): string {
    return localName(year.name, year.name_my, locale);
  }

  function day(date: string): string {
    return format.dateTime(new Date(`${date}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  }

  function openForm(year?: AcademicYear) {
    setYearForm((state) => ({ open: true, year, key: state.key + 1 }));
  }

  function closeConfirmCurrent(next: boolean) {
    if (next || setCurrent.isPending) return;
    setConfirmCurrent((state) => ({ ...state, open: false }));
  }

  async function makeCurrent(year: AcademicYear) {
    setCurrentError(null);
    try {
      await setCurrent.mutateAsync(year.id);
      setConfirmCurrent((state) => ({ ...state, open: false, done: true }));
    } catch (error) {
      const message = error instanceof ApiError ? apiErrorToFieldErrors(error).form : undefined;
      setCurrentError(message ? text(message) : t("years.setCurrentFailed"));
    }
  }

  const columns: DataTableColumn<AcademicYear>[] = [
    {
      key: "name",
      header: t("years.name"),
      cell: (year) => (
        <div className="flex flex-col">
          <span className="font-medium">{year.name}</span>
          {year.name_my && (
            <span lang="my" className="text-muted-foreground">
              {year.name_my}
            </span>
          )}
        </div>
      ),
    },
    { key: "start", header: t("years.start"), cell: (year) => day(year.start_date), className: "whitespace-nowrap" },
    { key: "end", header: t("years.end"), cell: (year) => day(year.end_date), className: "whitespace-nowrap" },
    {
      key: "status",
      header: t("years.status"),
      cell: (year) => (year.is_current ? <ToneBadge tone="success">{t("years.current")}</ToneBadge> : null),
    },
    {
      key: "actions",
      header: t("actions.label"),
      cell: (year) => (
        <div className="flex gap-(--space-2)">
          <Button variant="outline" onClick={() => openForm(year)} className="px-(--space-3)">
            {t("actions.edit")}
            <span className="sr-only"> {name(year)}</span>
          </Button>
          <Button
            variant="outline"
            onClick={() => setTerms((state) => ({ open: true, year, key: state.key + 1 }))}
            className="px-(--space-3)"
          >
            {t("terms.action")}
            <span className="sr-only"> {name(year)}</span>
          </Button>
          {!year.is_current && (
            <Button variant="outline" onClick={() => {
                setCurrentError(null);
                setConfirmCurrent({ open: true, year, done: false });
              }} className="px-(--space-3)">
              {t("years.setCurrent")}
              <span className="sr-only"> {name(year)}</span>
            </Button>
          )}
          <Button variant="outline" onClick={() => setDeleting({ open: true, year })} className="px-(--space-3)">
            {t("actions.delete")}
            <span className="sr-only"> {name(year)}</span>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section aria-labelledby="academic-years-heading" className="flex flex-col gap-(--space-4)">
      <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
        <h2 id="academic-years-heading" className="text-(length:--font-size-section) font-semibold">
          {t("years.title")}
        </h2>
        <Button ref={addRef} onClick={() => openForm()} className="px-(--space-4)">
          {t("years.add")}
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={years}
        isLoading={isLoading}
        caption={t("years.caption")}
        empty={
          <SetupEmptyState
            step="year"
            action={
              <Button onClick={() => openForm()} className="px-(--space-4)">
                {t("years.add")}
              </Button>
            }
          />
        }
      />

      <YearFormModal
        key={`form-${yearForm.key}`}
        open={yearForm.open}
        onOpenChange={(open) => setYearForm((state) => ({ ...state, open }))}
        year={yearForm.year}
      />

      {terms.year && (
        <TermsModal
          key={`terms-${terms.key}`}
          year={terms.year}
          open={terms.open}
          onOpenChange={(open) => setTerms((state) => ({ ...state, open }))}
        />
      )}

      <Modal
        open={confirmCurrent.open}
        onOpenChange={closeConfirmCurrent}
        title={confirmCurrent.year ? t("years.setCurrentTitle", { name: name(confirmCurrent.year) }) : ""}
        description={confirmCurrent.year ? t("years.setCurrentConfirm", { name: name(confirmCurrent.year) }) : undefined}
        size="sm"
        hideCloseButton={setCurrent.isPending}
        returnFocusTo={confirmCurrent.done ? addRef : undefined}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => closeConfirmCurrent(false)}
              disabled={setCurrent.isPending}
              className="px-(--space-4)"
            >
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => confirmCurrent.year && makeCurrent(confirmCurrent.year)}
              disabled={setCurrent.isPending}
              className="px-(--space-4)"
            >
              {t("years.setCurrent")}
            </Button>
          </>
        }
      >
        {currentError && <FormAlert>{currentError}</FormAlert>}
      </Modal>

      <DeleteRecordModal
        open={deleting.open}
        onOpenChange={(open) => setDeleting((state) => ({ ...state, open }))}
        title={deleting.year ? t("years.deleteTitle", { name: name(deleting.year) }) : ""}
        onConfirm={async () => {
          if (deleting.year) await deleteYear.mutateAsync(deleting.year.id);
        }}
        returnFocusTo={addRef}
      />
    </section>
  );
}
