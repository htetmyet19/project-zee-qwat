"use client";

// Academics > Teacher allocation: pick a section of the selected year, then
// choose a teacher for each subject of its grade's curriculum. Choices are
// staged until "Save changes", which sends each changed row in turn: a first
// teacher creates the assignment, another teacher updates it, "Not assigned"
// deletes it. Teachers whose account was
// deactivated keep their assignments (and class teacher slots), marked
// "Teacher inactive" so the admin can reassign; the pickers list active
// teachers only, plus the row's current teacher.

import { ListChecks } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { useDeleteErrorText } from "@/components/academics/DeleteRecordModal";
import { FormAlert, useAcademicText } from "@/components/academics/form-errors";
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

/** Each staged row's choice by subject id: a teacher id as text, or "" for "Not assigned". */
type Staged = Record<number, string>;

function savedValue(row: AllocationRow): string {
  return row.assignment ? String(row.assignment.teacher) : "";
}

function SectionAllocation({ year, section }: { year: AcademicYear; section: Section }) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const text = useAcademicText();
  const deleteErrorText = useDeleteErrorText();
  const curriculum = useCurriculum({ academic_year: year.id, grade: section.grade });
  const assignments = useTeachingAssignments({ academic_year: year.id, section: section.id });
  const teacherOptions = useTeacherOptions();
  const save = useSaveRecord<TeachingAssignment>("teaching-assignments");
  const remove = useDeleteRecord("teaching-assignments");
  const [staged, setStaged] = useState<Staged>({});
  const [saving, setSaving] = useState(false);
  // The refused row's message, by subject id (one at most: saving stops there).
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);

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

  function subjectName(row: AllocationRow): string {
    return localName(row.subject_name, row.subject_name_my, locale);
  }

  function valueFor(row: AllocationRow): string {
    return staged[row.subject] ?? savedValue(row);
  }

  // Rows whose choice differs from the saved assignment, in row (curriculum) order.
  const changed = rows.filter((row) => staged[row.subject] !== undefined && staged[row.subject] !== savedValue(row));
  const canSave = !saving && changed.length > 0;

  function choose(row: AllocationRow, value: string) {
    // While saving, the pickers keep showing what is being saved (they're controlled).
    if (saving) return;
    setSavedNotice(false);
    setRowErrors((current) => {
      const rest = { ...current };
      delete rest[row.subject];
      return rest;
    });
    setStaged((current) => ({ ...current, [row.subject]: value }));
  }

  /** Sends one row's change: DELETE, PATCH {teacher} or POST, by what's saved now. */
  async function send(row: AllocationRow, value: string) {
    if (value === "") {
      if (row.assignment) await remove.mutateAsync(row.assignment.id);
    } else if (row.assignment) {
      await save.mutateAsync({ id: row.assignment.id, data: { teacher: Number(value) } });
    } else {
      await save.mutateAsync({ data: { section: section.id, subject: row.subject, teacher: Number(value) } });
    }
  }

  async function saveChanges() {
    if (!canSave) return;
    setSaving(true);
    setRowErrors({});
    setSavedNotice(false);
    setReloadFailed(false);
    const done: number[] = [];
    let failed = false;
    for (const row of changed) {
      const value = staged[row.subject];
      try {
        await send(row, value);
        done.push(row.subject);
      } catch (err) {
        let message: string;
        if (value === "") {
          message = deleteErrorText(err);
        } else {
          const raw = err instanceof ApiError ? errorMessage(err) : undefined;
          message = raw ? text(raw) : t("saveFailed");
        }
        setRowErrors({ [row.subject]: message });
        failed = true;
        break;
      }
    }
    // Wait for the fresh assignments before dropping the saved rows' staged
    // choices, so the next save works on the current assignment ids.
    if (done.length > 0) {
      const fresh = await assignments.refetch();
      if (fresh.isError) setReloadFailed(true);
    }
    setStaged((current) => {
      const rest = { ...current };
      for (const subject of done) delete rest[subject];
      return rest;
    });
    setSaving(false);
    setSavedNotice(!failed);
  }

  const listSeparator = locale === "my" ? "၊ " : ", ";

  return (
    <div className="flex flex-col gap-(--space-4)">
      {classTeacher}
      {teachers.length === 0 && <p className="text-muted-foreground">{t("allocation.noTeachers")}</p>}
      <ul
        aria-label={t("allocation.listLabel", { section: localName(section.display_name, section.display_name_my, locale) })}
        className="flex flex-col divide-y rounded-(--card-radius) border bg-card"
      >
        {rows.map((row) => (
          <AllocationRowItem
            key={row.subject}
            row={row}
            subjectName={subjectName(row)}
            value={valueFor(row)}
            onChange={(value) => choose(row, value)}
            busy={saving}
            error={rowErrors[row.subject]}
            teachers={teachers}
          />
        ))}
      </ul>
      {reloadFailed && <FormAlert>{t("allocation.reloadFailed")}</FormAlert>}
      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className="min-w-0 text-muted-foreground wrap-break-word">
          {saving
            ? t("actions.saving")
            : changed.length > 0
              ? t("allocation.unsaved", { subjects: changed.map(subjectName).join(listSeparator) })
              : savedNotice
                ? t("allocation.saved")
                : null}
        </p>
        {/* aria-disabled rather than disabled, so focus stays on the button after a save. */}
        <Button
          onClick={() => void saveChanges()}
          aria-disabled={!canSave}
          className="shrink-0 px-(--space-4) aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {saving ? t("actions.saving") : t("allocation.save")}
        </Button>
      </div>
    </div>
  );
}

interface AllocationRowItemProps {
  row: AllocationRow;
  subjectName: string;
  /** The staged choice, else the saved teacher: a teacher id as text, or "" for "Not assigned". */
  value: string;
  onChange: (value: string) => void;
  /** Saving: changes are ignored until it's done. */
  busy: boolean;
  error?: string;
  teachers: PersonOption[];
}

/** One subject and its teacher picker. Changes are staged until "Save changes". */
function AllocationRowItem({ row, subjectName, value, onChange, busy, error, teachers }: AllocationRowItemProps) {
  const t = useTranslations("admin.academics");
  const selectId = useId();
  const errorId = `${selectId}-error`;
  const { assignment } = row;

  const options = teachers.map((teacher) => ({ id: teacher.id, label: teacher.full_name }));
  // The saved teacher, when the active-teacher list doesn't have them
  // (deactivated), stays a choice so the row can be kept unchanged.
  if (assignment && !options.some((option) => option.id === assignment.teacher)) {
    options.unshift({
      id: assignment.teacher,
      label: assignment.teacher_is_active
        ? assignment.teacher_name
        : t("sections.teacherInactiveOption", { name: assignment.teacher_name }),
    });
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
            value={value}
            onChange={(event) => onChange(event.target.value)}
            // Not `disabled`: that would drop keyboard focus while saving.
            aria-disabled={busy || undefined}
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
