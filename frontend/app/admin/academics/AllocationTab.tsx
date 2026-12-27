"use client";

// Academics > Teacher allocation: pick a section of the selected year, then
// choose a teacher for each subject of its grade's curriculum. Each change
// saves at once: a first teacher creates the assignment, another teacher
// updates it, "Not assigned" deletes it. Teachers whose account was
// deactivated keep their assignments (and class teacher slots), marked
// "Teacher inactive" so the admin can reassign; the pickers list active
// teachers only, plus the row's current teacher.

import { ListChecks } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { useDeleteErrorText } from "@/components/academics/DeleteRecordModal";
import { useAcademicText } from "@/components/academics/form-errors";
import { SetupEmptyState } from "@/components/academics/SetupEmptyState";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { type AllocationRow, allocationRows, localName } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import {
  useCurriculum,
  useDeleteRecord,
  useSaveRecord,
  useSections,
  useTeacherOptions,
  useTeachingAssignments,
} from "@/services/academics";
import type { AcademicYear, PersonOption, Section, TeachingAssignment } from "@/types/api";

export function AllocationTab({ year }: { year: AcademicYear }) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const sections = useSections({ academic_year: year.id });
  const [chosenId, setChosenId] = useState<number | undefined>();
  const selectId = useId();

  if (sections.isPending) {
    return <Loading />;
  }
  if (sections.isError && !sections.data) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState
          title={t("allocation.loadError")}
          role="alert"
          action={
            <Button variant="outline" onClick={() => void sections.refetch()} className="px-(--space-4)">
              {tCommon("retry")}
            </Button>
          }
        />
      </section>
    );
  }

  const sectionList = sections.data?.results ?? [];
  if (sectionList.length === 0) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <SetupEmptyState step="section" />
      </section>
    );
  }

  // The chosen section, or the first one (also when the chosen one is gone).
  const section = sectionList.find((item) => item.id === chosenId) ?? sectionList[0];

  return (
    <section aria-labelledby="allocation-heading" className="flex min-w-0 flex-col gap-(--space-4)">
      <h2 id="allocation-heading" className="text-(length:--font-size-section) font-semibold">
        {t("tabs.allocation")}
      </h2>
      <div className="flex flex-col gap-(--space-2) sm:w-64">
        <Label htmlFor={selectId}>{t("allocation.section")}</Label>
        <select
          id={selectId}
          value={String(section.id)}
          onChange={(event) => setChosenId(Number(event.target.value))}
          className={nativeSelectClassName}
        >
          {sectionList.map((item) => (
            <option key={item.id} value={item.id}>
              {localName(item.display_name, item.display_name_my, locale)}
            </option>
          ))}
        </select>
      </div>
      {/* Remounted per section, so no row keeps another section's saving state or error. */}
      <SectionAllocation key={section.id} year={year} section={section} />
    </section>
  );
}

function SectionAllocation({ year, section }: { year: AcademicYear; section: Section }) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const curriculum = useCurriculum({ academic_year: year.id, grade: section.grade });
  const assignments = useTeachingAssignments({ academic_year: year.id, section: section.id });
  const teacherOptions = useTeacherOptions();

  const queries = [curriculum, assignments, teacherOptions];
  if (queries.some((query) => query.isPending)) {
    return <Loading />;
  }
  if (queries.some((query) => query.isError && !query.data)) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState
          title={t("allocation.loadError")}
          role="alert"
          action={
            <Button
              variant="outline"
              onClick={() => queries.forEach((query) => void query.refetch())}
              className="px-(--space-4)"
            >
              {tCommon("retry")}
            </Button>
          }
        />
      </section>
    );
  }

  const gradeName = localName(section.grade_name, section.grade_name_my, locale);
  const rows = allocationRows(curriculum.data?.results ?? [], assignments.data?.results ?? []);
  const teachers = teacherOptions.data ?? [];

  const classTeacher = (
    <p data-class-teacher className="flex flex-wrap items-center gap-(--space-2)">
      <span className="wrap-break-word">
        {t("sections.classTeacher")}: {section.class_teacher_name ?? t("sections.noTeacher")}
      </span>
      {section.class_teacher_is_active === false && <ToneBadge tone="warning">{t("teacherInactive")}</ToneBadge>}
    </p>
  );

  if (rows.length === 0) {
    const query = new URLSearchParams(searchParams.toString());
    query.set("tab", "subjects");
    return (
      <div className="flex flex-col gap-(--space-4)">
        {classTeacher}
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={ListChecks}
            title={t("allocation.noCurriculum", { grade: gradeName })}
            description={t("setup.curriculum.description")}
            action={
              <Button variant="outline" asChild className="px-(--space-4)">
                <Link href={`/admin/academics?${query.toString()}`}>{t("setup.curriculum.action")}</Link>
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-(--space-4)">
      {classTeacher}
      {teachers.length === 0 && <p className="text-muted-foreground">{t("allocation.noTeachers")}</p>}
      <ul
        aria-label={t("allocation.listLabel", { section: localName(section.display_name, section.display_name_my, locale) })}
        className="flex flex-col divide-y rounded-(--card-radius) border bg-card"
      >
        {rows.map((row) => (
          <AllocationRowItem key={row.subject} section={section} row={row} teachers={teachers} />
        ))}
      </ul>
    </div>
  );
}

interface AllocationRowItemProps {
  section: Section;
  row: AllocationRow;
  teachers: PersonOption[];
}

/** One subject: its teacher picker, saving as soon as it changes. */
function AllocationRowItem({ section, row, teachers }: AllocationRowItemProps) {
  const t = useTranslations("admin.academics");
  const locale = useLocale();
  const text = useAcademicText();
  const deleteErrorText = useDeleteErrorText();
  const save = useSaveRecord<TeachingAssignment>("teaching-assignments");
  const remove = useDeleteRecord("teaching-assignments");
  const [error, setError] = useState<string | null>(null);
  const selectId = useId();
  const errorId = `${selectId}-error`;

  const { assignment } = row;
  const serverValue = assignment ? String(assignment.teacher) : "";
  // The choice being saved, shown until the refetched assignment matches it
  // (so the picker doesn't jump back while the list refreshes).
  const [pendingValue, setPendingValue] = useState<string | null>(null);
  const [seenServerValue, setSeenServerValue] = useState(serverValue);
  if (serverValue !== seenServerValue) {
    setSeenServerValue(serverValue);
    setPendingValue(null);
  }

  const subjectName = localName(row.subject_name, row.subject_name_my, locale);
  const saving = save.isPending || remove.isPending;

  const options = teachers.map((teacher) => ({ id: teacher.id, label: teacher.full_name }));
  // The current teacher, when the active-teacher list doesn't have them (deactivated).
  if (assignment && !options.some((option) => option.id === assignment.teacher)) {
    options.unshift({
      id: assignment.teacher,
      label: assignment.teacher_is_active
        ? assignment.teacher_name
        : t("sections.teacherInactiveOption", { name: assignment.teacher_name }),
    });
  }

  async function change(value: string) {
    // While a save runs, the picker keeps showing that choice (it's controlled).
    if (saving || value === serverValue) return;
    setError(null);
    setPendingValue(value);
    try {
      if (value === "") {
        if (assignment) await remove.mutateAsync(assignment.id);
      } else if (assignment) {
        await save.mutateAsync({ id: assignment.id, data: { teacher: Number(value) } });
      } else {
        await save.mutateAsync({ data: { section: section.id, subject: row.subject, teacher: Number(value) } });
      }
    } catch (err) {
      setPendingValue(null);
      if (value === "") {
        setError(deleteErrorText(err));
        return;
      }
      const message = err instanceof ApiError ? errorMessage(err) : undefined;
      setError(message ? text(message) : t("saveFailed"));
    }
  }

  return (
    <li className="flex flex-col gap-(--space-2) px-(--space-4) py-(--space-3)">
      <div className="flex flex-col gap-(--space-2) sm:flex-row sm:items-center sm:justify-between">
        <span className="font-medium wrap-break-word">{subjectName}</span>
        <div className="flex flex-wrap items-center gap-(--space-2)">
          {assignment && !assignment.teacher_is_active && (
            <ToneBadge tone="warning">{t("teacherInactive")}</ToneBadge>
          )}
          <select
            id={selectId}
            aria-label={t("allocation.teacherFor", { subject: subjectName })}
            value={pendingValue ?? serverValue}
            onChange={(event) => void change(event.target.value)}
            // Not `disabled`: that would drop keyboard focus while saving. Changes wait instead.
            aria-disabled={saving || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`${nativeSelectClassName} sm:w-64`}
          >
            <option value="">{t("allocation.notAssigned")}</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          {/* Always rendered, so screen readers announce the change. */}
          <span role="status" className="text-(length:--font-size-caption) text-muted-foreground empty:hidden">
            {saving ? t("actions.saving") : ""}
          </span>
        </div>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-(length:--font-size-caption) text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}

/** The message to show for a refused save: `detail`, else the first field message. */
function errorMessage(err: ApiError): string | undefined {
  const { form, fields } = apiErrorToFieldErrors(err);
  return form ?? Object.values(fields)[0];
}
