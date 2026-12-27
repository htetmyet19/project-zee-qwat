"use client";

// The grade × subject checklist for one year: rows are grades, columns are
// subjects, one labelled checkbox per cell. Ticks are kept per grade until
// "Save changes", which replaces each changed grade's subject set (PUT
// curriculum/), one grade at a time in grade order, stopping at the first
// refusal. Saving is refused while the year's rows are not all loaded (a
// missing row would be deleted by the whole-set save). The grid scrolls sideways in its own box with the grade column
// pinned. The Subjects & curriculum tab remounts it per year (React `key`).

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { FormAlert, useAcademicText } from "@/components/academics/form-errors";
import { Button } from "@/components/ui/button";
import { localName, toggleId } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { useSetCurriculum } from "@/services/academics";
import type { CurriculumEntry, Grade, Subject } from "@/types/api";

export interface CurriculumGridProps {
  yearId: number;
  /** In grade order (as the API lists them). */
  grades: Grade[];
  subjects: Subject[];
  /** The year's curriculum rows. */
  entries: CurriculumEntry[];
  /** False while the rows are loading, incomplete or failed to refresh: Save is then refused. */
  entriesComplete: boolean;
}

type IdSets = Record<number, number[]>;

function sameIds(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Each grade's saved subject ids, sorted. */
function savedSets(yearId: number, entries: CurriculumEntry[]): IdSets {
  const sets: IdSets = {};
  for (const entry of entries) {
    if (entry.academic_year !== yearId) continue;
    (sets[entry.grade] ??= []).push(entry.subject);
  }
  for (const ids of Object.values(sets)) ids.sort((a, b) => a - b);
  return sets;
}

export function CurriculumGrid({ yearId, grades, subjects, entries, entriesComplete }: CurriculumGridProps) {
  const t = useTranslations("admin.academics");
  const locale = useLocale();
  const text = useAcademicText();
  const setCurriculum = useSetCurriculum();
  // The edited set of every grade the admin has touched (sorted ids).
  const [edits, setEdits] = useState<IdSets>({});
  // Sets the server just confirmed, used until the refetched rows arrive.
  const [confirmed, setConfirmed] = useState<IdSets>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const fetched = savedSets(yearId, entries);
  const saved: IdSets = { ...fetched, ...confirmed };

  // When fresh rows arrive (after a save, or another admin's change), they
  // replace the confirmed sets, and edits they now match are dropped, so a
  // grade only counts as changed while it differs from the server.
  const [seenEntries, setSeenEntries] = useState(entries);
  if (entries !== seenEntries) {
    setSeenEntries(entries);
    setConfirmed({});
    setEdits((current) => {
      const kept: IdSets = {};
      for (const [grade, ids] of Object.entries(current)) {
        if (!sameIds(ids, fetched[Number(grade)] ?? [])) kept[Number(grade)] = ids;
      }
      return kept;
    });
  }

  function idsFor(gradeId: number): number[] {
    return edits[gradeId] ?? saved[gradeId] ?? [];
  }

  const changed = grades.filter((grade) => edits[grade.id] && !sameIds(edits[grade.id], saved[grade.id] ?? []));
  const canSave = !saving && changed.length > 0 && entriesComplete;

  function gradeName(grade: Grade): string {
    return localName(grade.name, grade.name_my, locale);
  }

  function toggle(gradeId: number, subjectId: number) {
    setSavedNotice(false);
    setEdits((current) => ({ ...current, [gradeId]: toggleId(current[gradeId] ?? saved[gradeId] ?? [], subjectId) }));
  }

  async function saveChanges() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    for (const grade of changed) {
      try {
        const result = await setCurriculum.mutateAsync({
          academic_year: yearId,
          grade: grade.id,
          subjects: edits[grade.id],
        });
        setConfirmed((current) => ({ ...current, [grade.id]: [...result.subjects].sort((a, b) => a - b) }));
        setEdits((current) => {
          const rest = { ...current };
          delete rest[grade.id];
          return rest;
        });
      } catch (err) {
        const { form, fields } = err instanceof ApiError ? apiErrorToFieldErrors(err) : { form: undefined, fields: {} };
        const message = form ?? Object.values(fields)[0];
        setError(t("curriculum.saveError", { grade: gradeName(grade), message: message ? text(message) : t("saveFailed") }));
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    setSavedNotice(true);
  }

  const listSeparator = locale === "my" ? "၊ " : ", ";

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      <div className="min-w-0 overflow-x-auto rounded-(--card-radius) border bg-card">
        <table className="w-max min-w-full border-collapse">
          <caption className="sr-only">{t("curriculum.caption")}</caption>
          <thead className="bg-(--neutral-bg)">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 bg-(--neutral-bg) px-(--space-4) py-(--space-3) text-left font-medium"
              >
                {t("curriculum.grade")}
              </th>
              {subjects.map((subject) => (
                <th key={subject.id} scope="col" className="min-w-24 px-(--space-3) py-(--space-3) text-center font-medium">
                  {localName(subject.name, subject.name_my, locale)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grades.map((grade) => {
              const ids = idsFor(grade.id);
              return (
                <tr key={grade.id} className="border-t">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 max-w-40 bg-card px-(--space-4) py-(--space-2) text-left font-medium wrap-break-word"
                  >
                    {gradeName(grade)}
                  </th>
                  {subjects.map((subject) => (
                    <td key={subject.id} className="p-0 text-center">
                      {/* The whole cell is the tap target. */}
                      <label className="flex h-(--button-height) cursor-pointer items-center justify-center has-disabled:cursor-not-allowed">
                        <input
                          type="checkbox"
                          aria-label={t("curriculum.cell", {
                            subject: localName(subject.name, subject.name_my, locale),
                            grade: gradeName(grade),
                          })}
                          checked={ids.includes(subject.id)}
                          onChange={() => toggle(grade.id, subject.id)}
                          disabled={saving}
                          className="size-5 accent-(--primary) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        />
                      </label>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className="min-w-0 text-muted-foreground wrap-break-word">
          {changed.length > 0
            ? t("curriculum.unsaved", { grades: changed.map(gradeName).join(listSeparator) })
            : savedNotice
              ? t("curriculum.saved")
              : null}
        </p>
        {/* aria-disabled rather than disabled, so focus stays on the button after a save. */}
        <Button
          onClick={() => void saveChanges()}
          aria-disabled={!canSave}
          className="shrink-0 px-(--space-4) aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {saving ? t("actions.saving") : t("curriculum.save")}
        </Button>
      </div>
      {!entriesComplete && <FormAlert>{t("curriculum.notLoaded")}</FormAlert>}
      {error && <FormAlert>{error}</FormAlert>}
    </div>
  );
}
