"use client";

// Add or edit a section of one grade in one year: name, Burmese name, room and
// class teacher. The grade and year come from where it was opened and are sent
// on create only (the API keeps them fixed afterwards). The Grades & sections
// tab remounts it (React `key`) each time it opens.
//
// The teacher list holds active teachers only. A section whose class teacher
// has since been deactivated keeps that teacher as an extra choice, marked
// "Teacher inactive", so it can be saved unchanged (the API accepts that).

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { type SectionFormInput, type SectionFormValues, sectionSchema } from "@/lib/academic-forms";
import { localName } from "@/lib/academic-helpers";
import { useSaveRecord, useTeacherOptions } from "@/services/academics";
import type { AcademicYear, Grade, Section } from "@/types/api";

const FIELDS = ["name", "name_my", "room", "class_teacher"] as const;

export interface SectionFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: AcademicYear;
  grade: Grade;
  /** The section to edit; leave out to add one. */
  section?: Section;
}

export function SectionFormModal({ open, onOpenChange, year, grade, section }: SectionFormModalProps) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const text = useAcademicText();
  const save = useSaveRecord<Section>("sections");
  const teacherOptions = useTeacherOptions();
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const teacherId = useId();

  const form = useForm<SectionFormInput, unknown, SectionFormValues>({
    resolver: zodResolver(sectionSchema),
    defaultValues: {
      name: section?.name ?? "",
      name_my: section?.name_my ?? "",
      room: section?.room ?? "",
      grade: grade.id,
      class_teacher: section?.class_teacher ?? null,
    },
  });
  const {
    register,
    control,
    formState: { errors },
  } = form;

  const options = (teacherOptions.data ?? []).map((teacher) => ({ id: teacher.id, label: teacher.full_name }));
  // The section's own class teacher, when the active-teacher list doesn't have
  // them (deactivated, or the list is still loading).
  if (section?.class_teacher != null && !options.some((option) => option.id === section.class_teacher)) {
    const name = section.class_teacher_name ?? "";
    options.unshift({
      id: section.class_teacher,
      label: section.class_teacher_is_active === false ? t("sections.teacherInactiveOption", { name }) : name,
    });
  }

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: SectionFormValues) {
    setFormError(null);
    const editable = { name: values.name, name_my: values.name_my, room: values.room, class_teacher: values.class_teacher };
    try {
      await save.mutateAsync(
        section
          ? { id: section.id, data: editable }
          : { data: { academic_year: year.id, grade: grade.id, ...editable } },
      );
      onOpenChange(false);
    } catch (error) {
      setFormError(placeServerErrors(error, FIELDS, form.setError, text, t("saveFailed")));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && save.isPending) return;
    onOpenChange(next);
  }

  const teacherError = fieldError(errors.class_teacher?.message);

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={section ? t("sections.edit") : t("sections.add")}
      description={t("sections.context", {
        grade: localName(grade.name, grade.name_my, locale),
        year: localName(year.name, year.name_my, locale),
      })}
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
        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <FormInput
            label={t("sections.name")}
            hint={t("sections.nameHint")}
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
        </div>
        <FormInput
          label={t("fields.room")}
          optional
          autoComplete="off"
          error={fieldError(errors.room?.message)}
          containerClassName="sm:w-1/2"
          {...register("room")}
        />
        <Controller
          control={control}
          name="class_teacher"
          render={({ field }) => (
            <div className="flex flex-col gap-(--space-2)">
              <Label htmlFor={teacherId}>
                {t("sections.classTeacher")}
                <span className="font-normal text-muted-foreground">{tCommon("optional")}</span>
              </Label>
              <select
                id={teacherId}
                ref={field.ref}
                name={field.name}
                value={field.value == null ? "" : String(field.value)}
                onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
                onBlur={field.onBlur}
                aria-invalid={teacherError ? true : undefined}
                aria-describedby={teacherError ? `${teacherId}-error` : undefined}
                className={nativeSelectClassName}
              >
                <option value="">{t("sections.none")}</option>
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              {teacherError && (
                <p id={`${teacherId}-error`} className="text-(length:--font-size-caption) text-destructive">
                  {teacherError}
                </p>
              )}
            </div>
          )}
        />
      </form>
    </Modal>
  );
}
