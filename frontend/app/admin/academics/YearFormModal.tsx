"use client";

// Add or edit an academic year: name, Burmese name, start and end date. The
// Years tab remounts it (React `key`) each time it opens, so the form starts
// from the year being edited (or empty). A date change that would leave terms
// or enrolments outside the year is refused by the API and shown above the form.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { type YearFormInput, type YearFormValues, yearSchema } from "@/lib/academic-forms";
import { useSaveRecord } from "@/services/academics";
import type { AcademicYear } from "@/types/api";

const FIELDS = ["name", "name_my", "start_date", "end_date"] as const;

export interface YearFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The year to edit; leave out to add one. */
  year?: AcademicYear;
}

export function YearFormModal({ open, onOpenChange, year }: YearFormModalProps) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const text = useAcademicText();
  const save = useSaveRecord<AcademicYear>("academic-years");
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();

  const form = useForm<YearFormInput, unknown, YearFormValues>({
    resolver: zodResolver(yearSchema),
    defaultValues: {
      name: year?.name ?? "",
      name_my: year?.name_my ?? "",
      start_date: year?.start_date ?? "",
      end_date: year?.end_date ?? "",
    },
  });
  const {
    register,
    formState: { errors },
  } = form;

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: YearFormValues) {
    setFormError(null);
    try {
      await save.mutateAsync({ id: year?.id, data: values });
      onOpenChange(false);
    } catch (error) {
      setFormError(placeServerErrors(error, FIELDS, form.setError, text, t("saveFailed")));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && save.isPending) return;
    onOpenChange(next);
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={year ? t("years.edit") : t("years.add")}
      hideCloseButton={save.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={save.isPending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={save.isPending} className="px-(--space-4)">
            {save.isPending ? t("actions.saving") : t("actions.save")}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <FormInput
          label={t("years.name")}
          hint={t("years.nameHint")}
          autoComplete="off"
          error={fieldError(errors.name?.message)}
          {...register("name")}
        />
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
            label={t("years.start")}
            type="date"
            error={fieldError(errors.start_date?.message)}
            {...register("start_date")}
          />
          <FormInput
            label={t("years.end")}
            type="date"
            error={fieldError(errors.end_date?.message)}
            {...register("end_date")}
          />
        </div>
      </form>
    </Modal>
  );
}
