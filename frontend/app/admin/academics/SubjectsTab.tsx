"use client";

// Academics > Subjects & curriculum: the school's subjects (Add, Edit,
// Delete), then the selected year's curriculum, a grade × subject checklist.

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { DeleteRecordModal } from "@/components/academics/DeleteRecordModal";
import { SetupEmptyState } from "@/components/academics/SetupEmptyState";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { useCurriculum, useDeleteRecord, useGrades, useSubjects } from "@/services/academics";
import type { AcademicYear, Subject } from "@/types/api";

import { CurriculumGrid } from "./CurriculumGrid";
import { SubjectFormModal } from "./SubjectFormModal";

export function SubjectsTab({ year }: { year: AcademicYear }) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const subjects = useSubjects();
  const grades = useGrades();
  const curriculum = useCurriculum({ academic_year: year.id });
  const deleteSubject = useDeleteRecord("subjects");
  // Deleting removes the button that opened the dialog: focus "Add subject" afterwards.
  const addRef = useRef<HTMLButtonElement>(null);

  // Bumping a key remounts the modal, so each opening starts fresh.
  const [subjectForm, setSubjectForm] = useState<{ open: boolean; subject?: Subject; key: number }>({
    open: false,
    key: 0,
  });
  const [deleting, setDeleting] = useState<{ open: boolean; subject?: Subject }>({ open: false });

  const subjectList = subjects.data?.results ?? [];
  const gradeList = grades.data?.results ?? [];
  const yearName = localName(year.name, year.name_my, locale);

  function name(subject: Subject): string {
    return localName(subject.name, subject.name_my, locale);
  }

  function openForm(subject?: Subject) {
    setSubjectForm((state) => ({ open: true, subject, key: state.key + 1 }));
  }

  const queries = [subjects, grades, curriculum];
  if (queries.some((query) => query.isPending)) {
    return <Loading />;
  }
  if (queries.some((query) => query.isError && !query.data)) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState
          title={t("subjects.loadError")}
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

  const columns: DataTableColumn<Subject>[] = [
    {
      key: "name",
      header: t("subjects.name"),
      cell: (subject) => (
        <div className="flex flex-col">
          <span className="font-medium">{subject.name}</span>
          {subject.name_my && (
            <span lang="my" className="text-muted-foreground">
              {subject.name_my}
            </span>
          )}
        </div>
      ),
    },
    { key: "code", header: t("subjects.code"), cell: (subject) => subject.code, className: "whitespace-nowrap" },
    {
      key: "actions",
      header: t("actions.label"),
      cell: (subject) => (
        <div className="flex gap-(--space-2)">
          <Button variant="outline" onClick={() => openForm(subject)} className="px-(--space-3)">
            {t("actions.edit")}
            <span className="sr-only"> {name(subject)}</span>
          </Button>
          <Button variant="outline" onClick={() => setDeleting({ open: true, subject })} className="px-(--space-3)">
            {t("actions.delete")}
            <span className="sr-only"> {name(subject)}</span>
          </Button>
        </div>
      ),
    },
  ];

  const addButton = (
    <Button onClick={() => openForm()} className="px-(--space-4)">
      {t("subjects.add")}
    </Button>
  );

  return (
    <div className="flex min-w-0 flex-col gap-(--space-8)">
      <section aria-labelledby="subjects-heading" className="flex min-w-0 flex-col gap-(--space-4)">
        <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
          <h2 id="subjects-heading" className="text-(length:--font-size-section) font-semibold">
            {t("subjects.title")}
          </h2>
          <Button ref={addRef} onClick={() => openForm()} className="px-(--space-4)">
            {t("subjects.add")}
          </Button>
        </div>
        <DataTable
          columns={columns}
          rows={subjectList}
          isLoading={false}
          caption={t("subjects.caption")}
          empty={<SetupEmptyState step="subject" action={addButton} />}
        />
      </section>

      {/* With no subjects, the step above says what to do first. */}
      {subjectList.length > 0 && (
        <section aria-labelledby="curriculum-heading" className="flex min-w-0 flex-col gap-(--space-4)">
          <div className="min-w-0">
            <h2 id="curriculum-heading" className="text-(length:--font-size-section) font-semibold">
              {t("curriculum.title", { year: yearName })}
            </h2>
            <p className="mt-(--space-1) text-muted-foreground">{t("curriculum.description", { year: yearName })}</p>
          </div>
          {gradeList.length === 0 ? (
            <section className="rounded-(--card-radius) border bg-card">
              <SetupEmptyState step="grade" />
            </section>
          ) : (
            <CurriculumGrid
              key={year.id}
              yearId={year.id}
              grades={gradeList}
              subjects={subjectList}
              entries={curriculum.data?.results ?? []}
              // Saving replaces whole sets: only from a fresh, complete list.
              entriesComplete={
                curriculum.isSuccess && curriculum.data.results.length === curriculum.data.count
              }
            />
          )}
        </section>
      )}

      <SubjectFormModal
        key={`subject-${subjectForm.key}`}
        open={subjectForm.open}
        onOpenChange={(open) => setSubjectForm((state) => ({ ...state, open }))}
        subject={subjectForm.subject}
      />

      <DeleteRecordModal
        open={deleting.open}
        onOpenChange={(open) => setDeleting((state) => ({ ...state, open }))}
        title={deleting.subject ? t("subjects.deleteTitle", { name: name(deleting.subject) }) : ""}
        onConfirm={async () => {
          if (deleting.subject) await deleteSubject.mutateAsync(deleting.subject.id);
        }}
        returnFocusTo={addRef}
      />
    </div>
  );
}
