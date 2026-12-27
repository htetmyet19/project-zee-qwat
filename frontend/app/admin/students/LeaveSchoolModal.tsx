"use client";

// "Mark as left": records (or changes, or clears) the last day a student
// attended, on their current-year enrolment. Nothing else changes: the
// student record stays active or inactive as it was, and the enrolment and
// class history are kept. Errors on fields this form doesn't show go in the
// form's alert. The student's detail dialog remounts it (React `key`) each
// time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert, placeServerErrors, useAcademicText } from "@/components/academics/form-errors";
import { FormInput } from "@/components/FormInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { type LeaveFormInput, type LeaveFormValues, leaveSchema } from "@/lib/academic-forms";
import { defaultLeaveDate } from "@/lib/academic-helpers";
import { useSaveRecord } from "@/services/academics";
import type { AcademicYear, Enrollment, StudentEnrollmentSummary } from "@/types/api";

const FIELDS = ["end_date"] as const;

export interface LeaveSchoolModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The student's name, shown under the title. */
  studentName: string;
  /** The student's enrolment in `year`. */
  enrollment: StudentEnrollmentSummary;
  /** The current academic year (the enrolment's year). */
  year: AcademicYear;
}

export function LeaveSchoolModal({ open, onOpenChange, studentName, enrollment, year }: LeaveSchoolModalProps) {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const text = useAcademicText();
  const save = useSaveRecord<Enrollment>("enrollments");
  const [formError, setFormError] = useState<string | null>(null);
  // Which button sent the pending request, so only that one says "Saving…".
  const [sending, setSending] = useState<"save" | "clear" | null>(null);
  const formId = useId();

  const form = useForm<LeaveFormInput, unknown, LeaveFormValues>({
    resolver: zodResolver(leaveSchema),
    defaultValues: { end_date: defaultLeaveDate(enrollment, year, new Date().toLocaleDateString("en-CA")) },
  });
  const {
    register,
    formState: { errors },
  } = form;

  async function send(endDate: string | null, button: "save" | "clear") {
    setFormError(null);
    setSending(button);
    try {
      await save.mutateAsync({ id: enrollment.id, data: { end_date: endDate } });
      onOpenChange(false);
    } catch (error) {
      setFormError(placeServerErrors(error, FIELDS, form.setError, text, tAcademics("saveFailed")));
    } finally {
      setSending(null);
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && save.isPending) return;
    onOpenChange(next);
  }

  const endDateError = errors.end_date?.message;

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={t("leave.title")}
      description={studentName}
      hideCloseButton={save.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={save.isPending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          {enrollment.end_date && (
            <Button
              variant="outline"
              onClick={() => send(null, "clear")}
              disabled={save.isPending}
              className="px-(--space-4)"
            >
              {sending === "clear" ? tAcademics("actions.saving") : t("leave.clear")}
            </Button>
          )}
          <Button type="submit" form={formId} disabled={save.isPending} className="px-(--space-4)">
            {sending === "save" ? tAcademics("actions.saving") : t("leave.save")}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={form.handleSubmit((values) => send(values.end_date, "save"))}
        className="flex flex-col gap-(--space-4)"
      >
        {formError && <FormAlert>{formError}</FormAlert>}
        <FormInput
          label={t("leave.date")}
          hint={t("leave.hint")}
          type="date"
          min={enrollment.start_date}
          max={year.end_date}
          error={endDateError ? text(endDateError) : undefined}
          containerClassName="sm:w-1/2"
          {...register("end_date")}
        />
      </form>
    </Modal>
  );
}
