"use client";

// A year's terms in one dialog with three views, so no dialog opens on top of
// another: the list (with Edit and Delete per term), the add/edit form, and the
// delete confirmation. "Back to terms" returns to the list. The server checks
// that a term is inside its year, doesn't overlap another and has a unique name;
// its refusals show on the matching field.

import { zodResolver } from "@hookform/resolvers/zod";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { useDeleteErrorText } from "@/components/academics/DeleteRecordModal";
import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { type TermFormInput, type TermFormValues, termSchema } from "@/lib/academic-forms";
import { localName } from "@/lib/academic-helpers";
import { useDeleteRecord, useSaveRecord, useTerms } from "@/services/academics";
import type { AcademicYear, Term } from "@/types/api";

const FIELDS = ["name", "name_my", "start_date", "end_date"] as const;

type View = { kind: "list" } | { kind: "form"; term: Term | null } | { kind: "delete"; term: Term };

export interface TermsModalProps {
  year: AcademicYear;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TermsModal({ year, open, onOpenChange }: TermsModalProps) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const format = useFormatter();
  const deleteErrorText = useDeleteErrorText();
  const terms = useTerms({ academic_year: year.id }, open);
  const save = useSaveRecord<Term>("terms");
  const remove = useDeleteRecord("terms");
  const [view, setView] = useState<View>({ kind: "list" });
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const formId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const busy = save.isPending || remove.isPending;

  // The button that switched views is gone: put focus somewhere useful in the
  // new view (the form focuses its first field itself). Not on first open,
  // where the dialog focuses its first control.
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    if (view.kind === "list") addRef.current?.focus();
    if (view.kind === "delete") cancelDeleteRef.current?.focus();
  }, [view]);

  function day(date: string): string {
    return format.dateTime(new Date(`${date}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  }

  function showList() {
    setDeleteError(null);
    setView({ kind: "list" });
  }

  function handleOpenChange(next: boolean) {
    if (!next && busy) return;
    if (!next) showList();
    onOpenChange(next);
  }

  async function confirmDelete(term: Term) {
    setDeleteError(null);
    try {
      await remove.mutateAsync(term.id);
      showList();
    } catch (error) {
      setDeleteError(deleteErrorText(error));
    }
  }

  const yearName = localName(year.name, year.name_my, locale);

  if (view.kind === "form") {
    return (
      <Modal
        open={open}
        onOpenChange={handleOpenChange}
        title={view.term ? t("terms.edit") : t("terms.add")}
        description={t("terms.title", { year: yearName })}
        hideCloseButton={busy}
        footer={
          <>
            <Button variant="outline" onClick={showList} disabled={busy} className="px-(--space-4)">
              {t("terms.back")}
            </Button>
            <Button type="submit" form={formId} disabled={busy} className="px-(--space-4)">
              {save.isPending ? t("actions.saving") : t("actions.save")}
            </Button>
          </>
        }
      >
        <TermForm key={view.term?.id ?? "new"} formId={formId} year={year} term={view.term} save={save} onSaved={showList} />
      </Modal>
    );
  }

  if (view.kind === "delete") {
    const { term } = view;
    return (
      <Modal
        open={open}
        onOpenChange={handleOpenChange}
        title={t("terms.delete")}
        description={t("deleteModal.description")}
        size="sm"
        hideCloseButton={busy}
        footer={
          <>
            <Button ref={cancelDeleteRef} variant="outline" onClick={showList} disabled={busy} className="px-(--space-4)">
              {t("terms.back")}
            </Button>
            <Button variant="destructive" onClick={() => confirmDelete(term)} disabled={busy} className="px-(--space-4)">
              {remove.isPending ? t("deleteModal.deleting") : t("deleteModal.confirm")}
            </Button>
          </>
        }
      >
        <p>{t("terms.deleteConfirm", { name: localName(term.name, term.name_my, locale) })}</p>
        {deleteError && <FormAlert>{deleteError}</FormAlert>}
      </Modal>
    );
  }

  const columns: DataTableColumn<Term>[] = [
    {
      key: "name",
      header: t("terms.name"),
      cell: (term) => (
        <div className="flex flex-col">
          <span className="font-medium">{term.name}</span>
          {term.name_my && (
            <span lang="my" className="text-muted-foreground">
              {term.name_my}
            </span>
          )}
        </div>
      ),
    },
    { key: "start", header: t("terms.start"), cell: (term) => day(term.start_date), className: "whitespace-nowrap" },
    { key: "end", header: t("terms.end"), cell: (term) => day(term.end_date), className: "whitespace-nowrap" },
    {
      key: "actions",
      header: t("actions.label"),
      cell: (term) => (
        <div className="flex gap-(--space-2)">
          <Button variant="outline" onClick={() => setView({ kind: "form", term })} className="px-(--space-3)">
            {t("actions.edit")}
            <span className="sr-only"> {term.name}</span>
          </Button>
          <Button variant="outline" onClick={() => setView({ kind: "delete", term })} className="px-(--space-3)">
            {t("actions.delete")}
            <span className="sr-only"> {term.name}</span>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={t("terms.title", { year: yearName })}
      size="lg"
      footer={
        <Button ref={addRef} onClick={() => setView({ kind: "form", term: null })} className="px-(--space-4)">
          {t("terms.add")}
        </Button>
      }
    >
      {terms.isError && !terms.data ? (
        <EmptyState
          title={t("terms.loadError")}
          role="alert"
          action={
            <Button variant="outline" onClick={() => terms.refetch()} className="px-(--space-4)">
              {tCommon("retry")}
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={terms.data?.results ?? []}
          isLoading={terms.isPending}
          caption={t("terms.caption")}
          empty={<EmptyState title={t("terms.empty")} />}
        />
      )}
    </Modal>
  );
}

interface TermFormProps {
  formId: string;
  year: AcademicYear;
  term: Term | null;
  save: ReturnType<typeof useSaveRecord<Term>>;
  onSaved: () => void;
}

function TermForm({ formId, year, term, save, onSaved }: TermFormProps) {
  const t = useTranslations("admin.academics");
  const text = useAcademicText();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<TermFormInput, unknown, TermFormValues>({
    resolver: zodResolver(termSchema),
    defaultValues: {
      name: term?.name ?? "",
      name_my: term?.name_my ?? "",
      start_date: term?.start_date ?? "",
      end_date: term?.end_date ?? "",
    },
  });
  const {
    register,
    setFocus,
    formState: { errors },
  } = form;

  useEffect(() => {
    setFocus("name");
  }, [setFocus]);

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: TermFormValues) {
    setFormError(null);
    try {
      // The year is set on create only; the API ignores it on PATCH.
      await save.mutateAsync(term ? { id: term.id, data: values } : { data: { academic_year: year.id, ...values } });
      onSaved();
    } catch (error) {
      setFormError(placeServerErrors(error, FIELDS, form.setError, text, t("saveFailed")));
    }
  }

  return (
    <form id={formId} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
      {formError && <FormAlert>{formError}</FormAlert>}
      <FormInput label={t("terms.name")} autoComplete="off" error={fieldError(errors.name?.message)} {...register("name")} />
      <FormInput
        label={t("fields.nameMy")}
        optional
        autoComplete="off"
        lang="my"
        error={fieldError(errors.name_my?.message)}
        {...register("name_my")}
      />
      <div className="grid gap-(--space-4) sm:grid-cols-2">
        <FormInput
          label={t("terms.start")}
          type="date"
          min={year.start_date}
          max={year.end_date}
          error={fieldError(errors.start_date?.message)}
          {...register("start_date")}
        />
        <FormInput
          label={t("terms.end")}
          type="date"
          min={year.start_date}
          max={year.end_date}
          error={fieldError(errors.end_date?.message)}
          {...register("end_date")}
        />
      </div>
    </form>
  );
}
