"use client";

// Enrol a student in a section of the current academic year, or move their
// current-year enrolment to another section: section, roll number (optional)
// and the first day in that class. With no current year it says to set one
// first. Errors on fields this form doesn't show (the student, the year, the
// leaving date) go in the form's alert. The student's detail dialog remounts
// it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { SetupEmptyState } from "@/components/academics/SetupEmptyState";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { EmptyState } from "@/components/EmptyState";
import { FormInput } from "@/components/FormInput";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { type EnrollmentFormInput, type EnrollmentFormValues, enrollmentSchema } from "@/lib/academic-forms";
import { defaultEnrolmentStart, localName } from "@/lib/academic-helpers";
import { useSaveRecord, useSections } from "@/services/academics";
import type { AcademicYear, Enrollment, Student } from "@/types/api";

const FIELDS = ["section", "roll_no", "start_date"] as const;

export interface EnrolModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Student;
  /** The school's current academic year, if it has one. */
  currentYear: AcademicYear | undefined;
}

export function EnrolModal({ open, onOpenChange, student, currentYear }: EnrolModalProps) {
  const t = useTranslations("admin.students");
  const tCommon = useTranslations("common");

  if (!currentYear) {
    return (
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title={t("actions.enrol")}
        size="sm"
        footer={
          <Button variant="outline" onClick={() => onOpenChange(false)} className="px-(--space-4)">
            {tCommon("close")}
          </Button>
        }
      >
        <EmptyState
          title={t("enrol.noCurrentYear")}
          description={t("enrol.noCurrentYearHint")}
          role="status"
          className="py-(--space-4)"
          action={<AcademicsLink href="/admin/academics" step="year" />}
        />
      </Modal>
    );
  }

  return <EnrolForm open={open} onOpenChange={onOpenChange} student={student} year={currentYear} />;
}

/** The "Go to …" button of an Academics set-up step. */
function AcademicsLink({ href, step }: { href: string; step: "year" | "section" }) {
  const t = useTranslations("admin.academics.setup");
  return (
    <Button variant="outline" asChild className="px-(--space-4)">
      <Link href={href}>{t(`${step}.action`)}</Link>
    </Button>
  );
}

function EnrolForm({
  open,
  onOpenChange,
  student,
  year,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Student;
  year: AcademicYear;
}) {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const text = useAcademicText();
  const save = useSaveRecord<Enrollment>("enrollments");
  const sections = useSections({ academic_year: year.id });
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const sectionId = useId();

  const enrollment = student.enrollment;
  const yearName = localName(year.name, year.name_my, locale);

  const form = useForm<EnrollmentFormInput, unknown, EnrollmentFormValues>({
    resolver: zodResolver(enrollmentSchema),
    defaultValues: {
      section: enrollment?.section,
      roll_no: enrollment?.roll_no ?? null,
      start_date: enrollment?.start_date ?? defaultEnrolmentStart(year, new Date().toLocaleDateString("en-CA")),
    },
  });
  const {
    register,
    control,
    formState: { errors },
  } = form;

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  async function onSubmit(values: EnrollmentFormValues) {
    setFormError(null);
    const data = { section: values.section, roll_no: values.roll_no ?? null, start_date: values.start_date };
    try {
      await save.mutateAsync(
        enrollment ? { id: enrollment.id, data } : { data: { ...data, student: student.id } },
      );
      onOpenChange(false);
    } catch (error) {
      setFormError(placeServerErrors(error, FIELDS, form.setError, text, tAcademics("saveFailed")));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && save.isPending) return;
    onOpenChange(next);
  }

  const sectionList = sections.data?.results ?? [];
  const noSections = sections.isSuccess && sectionList.length === 0;
  const sectionError = fieldError(errors.section?.message);

  let body;
  if (sections.isPending) {
    body = <Loading />;
  } else if (sections.isError) {
    body = (
      <EmptyState
        title={tAcademics("grades.loadError")}
        role="alert"
        className="py-(--space-4)"
        action={
          <Button variant="outline" onClick={() => sections.refetch()} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        }
      />
    );
  } else if (noSections) {
    body = (
      <SetupEmptyState
        step="section"
        className="py-(--space-4)"
        action={<AcademicsLink href={`/admin/academics?tab=classes&year=${year.id}`} step="section" />}
      />
    );
  } else {
    body = (
      <form id={formId} noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <Controller
          control={control}
          name="section"
          render={({ field }) => (
            <div className="flex flex-col gap-(--space-2)">
              <Label htmlFor={sectionId}>{t("enrol.section")}</Label>
              <select
                id={sectionId}
                ref={field.ref}
                name={field.name}
                value={field.value == null ? "" : String(field.value)}
                onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
                onBlur={field.onBlur}
                aria-invalid={sectionError ? true : undefined}
                aria-describedby={sectionError ? `${sectionId}-error` : undefined}
                className={nativeSelectClassName}
              >
                <option value="" disabled>
                  {t("enrol.chooseSection")}
                </option>
                {sectionList.map((section) => (
                  <option key={section.id} value={section.id}>
                    {localName(section.display_name, section.display_name_my, locale)}
                  </option>
                ))}
              </select>
              {sectionError && (
                <p id={`${sectionId}-error`} className="text-(length:--font-size-caption) text-destructive">
                  {sectionError}
                </p>
              )}
            </div>
          )}
        />
        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <FormInput
            label={t("enrol.rollNo")}
            optional
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            error={fieldError(errors.roll_no?.message)}
            {...register("roll_no", { setValueAs: (value) => (value === "" || value == null ? null : Number(value)) })}
          />
          <FormInput
            label={t("enrol.startDate")}
            hint={t("enrol.startDateHint")}
            type="date"
            min={year.start_date}
            max={year.end_date}
            error={fieldError(errors.start_date?.message)}
            {...register("start_date")}
          />
        </div>
      </form>
    );
  }

  const canSubmit = sections.isSuccess && !noSections;

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={enrollment ? t("enrol.changeTitle", { year: yearName }) : t("enrol.title", { year: yearName })}
      description={student.full_name}
      hideCloseButton={save.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={save.isPending} className="px-(--space-4)">
            {canSubmit ? tCommon("cancel") : tCommon("close")}
          </Button>
          {canSubmit && (
            <Button type="submit" form={formId} disabled={save.isPending} className="px-(--space-4)">
              {save.isPending ? tAcademics("actions.saving") : enrollment ? tAcademics("actions.save") : t("actions.enrol")}
            </Button>
          )}
        </>
      }
    >
      {body}
    </Modal>
  );
}
