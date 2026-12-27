"use client";

// Add or edit a grade: name, Burmese name and order (grades are listed by
// order, lowest first). Grades aren't tied to a year. The Grades & sections
// tab remounts it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { type GradeFormInput, type GradeFormValues, gradeSchema } from "@/lib/academic-forms";
import { useSaveRecord } from "@/services/academics";
import type { Grade } from "@/types/api";

const FIELDS = ["name", "name_my", "order"] as const;

export interface GradeFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The grade to edit; leave out to add one. */
  grade?: Grade;
  /** The order a new grade starts with (after the last one). */
  nextOrder: number;
}

export function GradeFormModal({ open, onOpenChange, grade, nextOrder }: GradeFormModalProps) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const text = useAcademicText();
  const save = useSaveRecord<Grade>("grades");
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();

  const form = useForm<GradeFormInput, unknown, GradeFormValues>({
    resolver: zodResolver(gradeSchema),
    defaultValues: { name: grade?.name ?? "", name_my: grade?.name_my ?? "", order: grade?.order ?? nextOrder },
  });
  const {
    register,
    formState: { errors },
  } = form;

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: GradeFormValues) {
    setFormError(null);
    try {
      await save.mutateAsync({ id: grade?.id, data: values });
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
      title={grade ? t("grades.edit") : t("grades.add")}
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
        <FormInput label={t("grades.name")} autoComplete="off" error={fieldError(errors.name?.message)} {...register("name")} />
        <FormInput
          label={t("fields.nameMy")}
          optional
          autoComplete="off"
          lang="my"
          error={fieldError(errors.name_my?.message)}
          {...register("name_my")}
        />
        <FormInput
          label={t("grades.order")}
          hint={t("grades.orderHint")}
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          step={1}
          error={fieldError(errors.order?.message)}
          containerClassName="sm:w-40"
          {...register("order", { valueAsNumber: true })}
        />
      </form>
    </Modal>
  );
}
