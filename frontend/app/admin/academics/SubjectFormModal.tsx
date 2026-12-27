"use client";

// Add or edit a subject: name, Burmese name and an optional code. Subjects
// aren't tied to a year; each grade's curriculum picks from them. The Subjects
// & curriculum tab remounts it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { type SubjectFormInput, type SubjectFormValues, subjectSchema } from "@/lib/academic-forms";
import { useSaveRecord } from "@/services/academics";
import type { Subject } from "@/types/api";

const FIELDS = ["name", "name_my", "code"] as const;

export interface SubjectFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The subject to edit; leave out to add one. */
  subject?: Subject;
}

export function SubjectFormModal({ open, onOpenChange, subject }: SubjectFormModalProps) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const text = useAcademicText();
  const save = useSaveRecord<Subject>("subjects");
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();

  const form = useForm<SubjectFormInput, unknown, SubjectFormValues>({
    resolver: zodResolver(subjectSchema),
    defaultValues: { name: subject?.name ?? "", name_my: subject?.name_my ?? "", code: subject?.code ?? "" },
  });
  const {
    register,
    formState: { errors },
  } = form;

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: SubjectFormValues) {
    setFormError(null);
    try {
      await save.mutateAsync({ id: subject?.id, data: values });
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
      title={subject ? t("subjects.edit") : t("subjects.add")}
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
          label={t("subjects.name")}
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
        <FormInput
          label={t("subjects.code")}
          hint={t("subjects.codeHint")}
          optional
          autoComplete="off"
          error={fieldError(errors.code?.message)}
          containerClassName="sm:w-1/2"
          {...register("code")}
        />
      </form>
    </Modal>
  );
}
