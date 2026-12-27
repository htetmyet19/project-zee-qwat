"use client";

// Academics > Grades & sections: one card per grade (in grade order) with Edit,
// Delete and "Add section", listing that grade's sections in the selected year
// with their class teacher (and a warning when that teacher's account is
// inactive) and room.

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { DeleteRecordModal } from "@/components/academics/DeleteRecordModal";
import { SetupEmptyState } from "@/components/academics/SetupEmptyState";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { localName, setupStep } from "@/lib/academic-helpers";
import { useDeleteRecord, useGrades, useSections } from "@/services/academics";
import type { AcademicYear, Grade, Section } from "@/types/api";

import { GradeFormModal } from "./GradeFormModal";
import { SectionFormModal } from "./SectionFormModal";

type Deleting = { open: boolean; target?: { kind: "grade"; grade: Grade } | { kind: "section"; section: Section } };

export function ClassesTab({ year }: { year: AcademicYear }) {
  const t = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const grades = useGrades();
  const sections = useSections({ academic_year: year.id });
  const deleteGrade = useDeleteRecord("grades");
  const deleteSection = useDeleteRecord("sections");
  // Deleting removes the button that opened the dialog: focus "Add grade" afterwards.
  const addGradeRef = useRef<HTMLButtonElement>(null);

  // Bumping a key remounts the modal, so each opening starts fresh.
  const [gradeForm, setGradeForm] = useState<{ open: boolean; grade?: Grade; key: number }>({ open: false, key: 0 });
  const [sectionForm, setSectionForm] = useState<{ open: boolean; grade?: Grade; section?: Section; key: number }>({
    open: false,
    key: 0,
  });
  const [deleting, setDeleting] = useState<Deleting>({ open: false });

  const gradeList = grades.data?.results ?? [];
  const sectionList = sections.data?.results ?? [];
  const yearName = localName(year.name, year.name_my, locale);
  const nextOrder = gradeList.reduce((max, grade) => Math.max(max, grade.order + 1), 1);

  function openGradeForm(grade?: Grade) {
    setGradeForm((state) => ({ open: true, grade, key: state.key + 1 }));
  }

  function openSectionForm(grade: Grade, section?: Section) {
    setSectionForm((state) => ({ open: true, grade, section, key: state.key + 1 }));
  }

  function sectionLabel(section: Section): string {
    return localName(section.display_name, section.display_name_my, locale);
  }

  if (grades.isPending || sections.isPending) {
    return <Loading />;
  }

  if ((grades.isError && !grades.data) || (sections.isError && !sections.data)) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState
          title={t("grades.loadError")}
          role="alert"
          action={
            <Button
              variant="outline"
              onClick={() => {
                void grades.refetch();
                void sections.refetch();
              }}
              className="px-(--space-4)"
            >
              {tCommon("retry")}
            </Button>
          }
        />
      </section>
    );
  }

  // This tab only renders with a year, so the step to show here is "grade" at most.
  const step = setupStep({
    years: 1,
    grades: gradeList.length,
    sections: sectionList.length,
    subjects: 1,
    curriculum: 1,
  });

  const addGradeButton = (
    <Button ref={addGradeRef} onClick={() => openGradeForm()} className="px-(--space-4)">
      {t("grades.add")}
    </Button>
  );

  return (
    <section aria-labelledby="grades-heading" className="flex flex-col gap-(--space-4)">
      <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
        <h2 id="grades-heading" className="text-(length:--font-size-section) font-semibold">
          {t("grades.title")}
        </h2>
        {step !== "grade" && addGradeButton}
      </div>

      {step === "grade" ? (
        <section className="rounded-(--card-radius) border bg-card">
          <SetupEmptyState step="grade" action={addGradeButton} />
        </section>
      ) : (
        <div className="flex flex-col gap-(--space-4)">
          {gradeList.map((grade) => {
            const gradeSections = sectionList.filter((section) => section.grade === grade.id);
            const headingId = `grade-${grade.id}-heading`;
            return (
              <section
                key={grade.id}
                aria-labelledby={headingId}
                className="flex min-w-0 flex-col gap-(--space-4) rounded-(--card-radius) border bg-card p-(--card-padding)"
              >
                <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h3 id={headingId} className="font-semibold wrap-break-word">
                      {grade.name}
                      {grade.name_my && (
                        <span lang="my" className="font-normal text-muted-foreground">
                          {" · "}
                          {grade.name_my}
                        </span>
                      )}
                    </h3>
                    <p className="text-(length:--font-size-caption) text-muted-foreground">
                      {t("grades.orderLabel", { order: grade.order })}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-(--space-2)">
                    <Button variant="outline" onClick={() => openGradeForm(grade)} className="px-(--space-3)">
                      {t("actions.edit")}
                      <span className="sr-only"> {grade.name}</span>
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setDeleting({ open: true, target: { kind: "grade", grade } })}
                      className="px-(--space-3)"
                    >
                      {t("actions.delete")}
                      <span className="sr-only"> {grade.name}</span>
                    </Button>
                    <Button variant="secondary" onClick={() => openSectionForm(grade)} className="px-(--space-3)">
                      {t("sections.add")}
                      <span className="sr-only"> {grade.name}</span>
                    </Button>
                  </div>
                </div>

                {gradeSections.length === 0 ? (
                  <p className="text-muted-foreground">{t("grades.noSections", { year: yearName })}</p>
                ) : (
                  <ul className="flex flex-col divide-y rounded-(--button-radius) border">
                    {gradeSections.map((section) => (
                      <li
                        key={section.id}
                        className="flex flex-col gap-(--space-2) px-(--space-4) py-(--space-3) sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-col gap-(--space-1)">
                          <span className="font-medium wrap-break-word">{sectionLabel(section)}</span>
                          <div className="flex flex-wrap items-center gap-x-(--space-3) gap-y-(--space-1) text-muted-foreground">
                            <span className="flex flex-wrap items-center gap-(--space-2)">
                              <span className="wrap-break-word">
                                {t("sections.classTeacher")}: {section.class_teacher_name ?? t("sections.noTeacher")}
                              </span>
                              {section.class_teacher_is_active === false && (
                                <ToneBadge tone="warning">{t("teacherInactive")}</ToneBadge>
                              )}
                            </span>
                            {section.room && <span>{t("sections.room", { room: section.room })}</span>}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-(--space-2)">
                          <Button variant="outline" onClick={() => openSectionForm(grade, section)} className="px-(--space-3)">
                            {t("actions.edit")}
                            <span className="sr-only"> {sectionLabel(section)}</span>
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => setDeleting({ open: true, target: { kind: "section", section } })}
                            className="px-(--space-3)"
                          >
                            {t("actions.delete")}
                            <span className="sr-only"> {sectionLabel(section)}</span>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <GradeFormModal
        key={`grade-${gradeForm.key}`}
        open={gradeForm.open}
        onOpenChange={(open) => setGradeForm((state) => ({ ...state, open }))}
        grade={gradeForm.grade}
        nextOrder={nextOrder}
      />

      {sectionForm.grade && (
        <SectionFormModal
          key={`section-${sectionForm.key}`}
          open={sectionForm.open}
          onOpenChange={(open) => setSectionForm((state) => ({ ...state, open }))}
          year={year}
          grade={sectionForm.grade}
          section={sectionForm.section}
        />
      )}

      <DeleteRecordModal
        open={deleting.open}
        onOpenChange={(open) => setDeleting((state) => ({ ...state, open }))}
        title={
          deleting.target?.kind === "grade"
            ? t("grades.deleteTitle", { name: localName(deleting.target.grade.name, deleting.target.grade.name_my, locale) })
            : deleting.target?.kind === "section"
              ? t("sections.deleteTitle", { name: sectionLabel(deleting.target.section) })
              : ""
        }
        onConfirm={async () => {
          const target = deleting.target;
          if (target?.kind === "grade") await deleteGrade.mutateAsync(target.grade.id);
          if (target?.kind === "section") await deleteSection.mutateAsync(target.section.id);
        }}
        returnFocusTo={addGradeRef}
      />
    </section>
  );
}
