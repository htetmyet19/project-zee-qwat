"use client";

// Create or edit a student record: admission number, names, date of birth,
// gender, admission date (optional) and whether the record is active. The
// Students page remounts it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { GENDERS, type StudentFormInput, type StudentFormValues, studentSchema } from "@/lib/academic-forms";
import { useSaveRecord } from "@/services/academics";
import type { Student } from "@/types/api";

const FIELDS = [
  "admission_no",
  "full_name",
  "name_my",
  "date_of_birth",
  "gender",
  "admission_date",
  "is_active",
] as const;

export interface StudentFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The student to edit; leave out to create one. */
  student?: Student;
}

export function StudentFormModal({ open, onOpenChange, student }: StudentFormModalProps) {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const text = useAcademicText();
  const save = useSaveRecord<Student>("students");
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const genderId = useId();
  const activeId = useId();

  const form = useForm<StudentFormInput, unknown, StudentFormValues>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      admission_no: student?.admission_no ?? "",
      full_name: student?.full_name ?? "",
      name_my: student?.name_my ?? "",
      date_of_birth: student?.date_of_birth ?? "",
      gender: student?.gender,
      admission_date: student?.admission_date ?? "",
      is_active: student?.is_active ?? true,
    },
  });
  const {
    register,
    formState: { errors },
  } = form;

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: StudentFormValues) {
    setFormError(null);
    try {
      await save.mutateAsync({ id: student?.id, data: values });
      onOpenChange(false);
    } catch (error) {
      setFormError(placeServerErrors(error, FIELDS, form.setError, text, tAcademics("saveFailed")));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && save.isPending) return;
    onOpenChange(next);
  }

  const genderError = fieldError(errors.gender?.message);
  const activeError = fieldError(errors.is_active?.message);

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={student ? t("form.editTitle") : t("form.createTitle")}
      hideCloseButton={save.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={save.isPending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={save.isPending} className="px-(--space-4)">
            {save.isPending ? tAcademics("actions.saving") : student ? tAcademics("actions.save") : t("create")}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <FormInput
          label={t("form.admissionNo")}
          autoComplete="off"
          error={fieldError(errors.admission_no?.message)}
          containerClassName="sm:w-1/2"
          {...register("admission_no")}
        />
        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <FormInput
            label={t("form.fullName")}
            autoComplete="off"
            error={fieldError(errors.full_name?.message)}
            {...register("full_name")}
          />
          <FormInput
            label={tAcademics("fields.nameMy")}
            optional
            autoComplete="off"
            lang="my"
            error={fieldError(errors.name_my?.message)}
            {...register("name_my")}
          />
        </div>
        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <FormInput
            label={t("form.dateOfBirth")}
            type="date"
            max={new Date().toLocaleDateString("en-CA")}
            error={fieldError(errors.date_of_birth?.message)}
            {...register("date_of_birth")}
          />
          <div className="flex flex-col gap-(--space-2)">
            <Label htmlFor={genderId}>{t("form.gender")}</Label>
            <select
              id={genderId}
              defaultValue={student?.gender ?? ""}
              aria-invalid={genderError ? true : undefined}
              aria-describedby={genderError ? `${genderId}-error` : undefined}
              className={nativeSelectClassName}
              // An unchosen gender is "", which the schema reports as required.
              {...register("gender")}
            >
              <option value="" disabled>
                {t("form.genderPlaceholder")}
              </option>
              {GENDERS.map((gender) => (
                <option key={gender} value={gender}>
                  {tAcademics(`gender.${gender}`)}
                </option>
              ))}
            </select>
            {genderError && (
              <p id={`${genderId}-error`} className="text-(length:--font-size-caption) text-destructive">
                {genderError}
              </p>
            )}
          </div>
        </div>
        <FormInput
          label={t("fields.admissionDate")}
          optional
          type="date"
          error={fieldError(errors.admission_date?.message)}
          containerClassName="sm:w-1/2"
          {...register("admission_date")}
        />
        <div className="flex flex-col gap-(--space-1)">
          <div className="flex items-center gap-(--space-2)">
            <input
              id={activeId}
              type="checkbox"
              aria-describedby={`${activeId}-hint${activeError ? ` ${activeId}-error` : ""}`}
              aria-invalid={activeError ? true : undefined}
              className="size-4 accent-(--brand-primary)"
              {...register("is_active")}
            />
            <Label htmlFor={activeId}>{t("form.isActive")}</Label>
          </div>
          <p id={`${activeId}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
            {t("form.isActiveHint")}
          </p>
          {activeError && (
            <p id={`${activeId}-error`} className="text-(length:--font-size-caption) text-destructive">
              {activeError}
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}
