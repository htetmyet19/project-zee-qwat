"use client";

// One student, opened from a row of the Students list: their record, their
// login and their class in the current academic year, with the actions on
// them. Each action opens its own dialog on top of this one; this one stays
// open and shows the result (useStudent is refetched after every change).
//
// Buttons keep their place when their label flips (Enrol → Change section,
// Link account → Unlink account), so focus returns to them after an action.

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, type RefObject, useState } from "react";

import { DeleteRecordModal } from "@/components/academics/DeleteRecordModal";
import { FormAlert, useAcademicText } from "@/components/academics/form-errors";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { useDeleteRecord } from "@/services/academics";
import { useStudent, useUnlinkAccount } from "@/services/students";
import type { AcademicYear, Student } from "@/types/api";

import { EnrolModal } from "./EnrolModal";
import { GuardiansSection } from "./GuardiansSection";
import { LeaveSchoolModal } from "./LeaveSchoolModal";
import { LeavingBadge, useDay } from "./LeavingBadge";
import { LinkAccountModal } from "./LinkAccountModal";
import { StudentFormModal } from "./StudentFormModal";

type Action = "edit" | "enrol" | "leave" | "link" | "unlink" | "delete";

export interface StudentDetailModalProps {
  /** The student to show; the last one stays set while the dialog closes. */
  studentId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The school's current academic year, if it has one: enrolling and leaving work on it. */
  currentYear: AcademicYear | undefined;
  /** Where focus goes once the student is deleted (their row is gone). */
  afterDeleteFocus: RefObject<HTMLElement | null>;
}

export function StudentDetailModal({ studentId, open, onOpenChange, currentYear, afterDeleteFocus }: StudentDetailModalProps) {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const text = useAcademicText();
  const query = useStudent(studentId);
  const unlink = useUnlinkAccount();
  const deleteStudent = useDeleteRecord("students");

  // One action dialog at a time. Bumping `key` remounts it, so each opening starts fresh.
  const [action, setAction] = useState<{ name: Action | null; open: boolean; key: number }>({
    name: null,
    open: false,
    key: 0,
  });
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  // The email in the unlink question, kept while that dialog closes (the student no longer has it).
  const [unlinkEmail, setUnlinkEmail] = useState("");
  const [deleted, setDeleted] = useState(false);

  function openAction(name: Action) {
    setUnlinkError(null);
    if (name === "unlink") setUnlinkEmail(query.data?.user?.email ?? "");
    setAction((state) => ({ name, open: true, key: state.key + 1 }));
  }

  function actionProps(name: Action) {
    return {
      open: action.name === name && action.open,
      onOpenChange: (next: boolean) => setAction((state) => ({ ...state, open: next })),
    };
  }

  // A failed refetch keeps the last copy, so a dialog closing after a delete doesn't flash an error.
  const student = query.data;

  async function confirmUnlink(target: Student) {
    setUnlinkError(null);
    try {
      await unlink.mutateAsync(target.id);
      setAction((state) => ({ ...state, open: false }));
    } catch (error) {
      let message: string | undefined;
      if (error instanceof ApiError) {
        const { form, fields } = apiErrorToFieldErrors(error);
        message = form ?? Object.values(fields)[0];
      }
      setUnlinkError(message ? text(message) : tAcademics("saveFailed"));
    }
  }

  let body: ReactNode;
  if (student) {
    body = <StudentDetails student={student} currentYear={currentYear} onAction={openAction} />;
  } else if (query.isError) {
    body = (
      <EmptyState
        title={t("detail.loadError")}
        role="alert"
        className="py-(--space-4)"
        action={
          <Button variant="outline" onClick={() => query.refetch()} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        }
      />
    );
  } else {
    body = <Loading />;
  }

  const enrollment = student?.enrollment ?? null;

  return (
    <>
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title={student?.full_name ?? tCommon("loading")}
        description={student?.name_my ? <span lang="my">{student.name_my}</span> : undefined}
        size="lg"
        returnFocusTo={deleted ? afterDeleteFocus : undefined}
        footer={
          <Button variant="outline" onClick={() => onOpenChange(false)} className="px-(--space-4)">
            {tCommon("close")}
          </Button>
        }
      >
        {body}
      </Modal>

      {student && (
        <>
          <StudentFormModal key={`edit-${action.key}`} {...actionProps("edit")} student={student} />
          <EnrolModal key={`enrol-${action.key}`} {...actionProps("enrol")} student={student} currentYear={currentYear} />
          {enrollment && currentYear && (
            <LeaveSchoolModal
              key={`leave-${action.key}`}
              {...actionProps("leave")}
              studentName={student.full_name}
              enrollment={enrollment}
              year={currentYear}
            />
          )}
          <LinkAccountModal key={`link-${action.key}`} {...actionProps("link")} student={student} />
          <Modal
            open={action.name === "unlink" && action.open}
            onOpenChange={(next) => {
              if (!next && unlink.isPending) return;
              setAction((state) => ({ ...state, open: next }));
            }}
            title={t("unlink.title", { email: unlinkEmail })}
            description={t("unlink.description", { name: student.full_name })}
            size="sm"
            hideCloseButton={unlink.isPending}
            footer={
              <>
                <Button
                  variant="outline"
                  onClick={() => setAction((state) => ({ ...state, open: false }))}
                  disabled={unlink.isPending}
                  className="px-(--space-4)"
                >
                  {tCommon("cancel")}
                </Button>
                <Button onClick={() => confirmUnlink(student)} disabled={unlink.isPending} className="px-(--space-4)">
                  {unlink.isPending ? t("unlink.unlinking") : t("actions.unlinkAccount")}
                </Button>
              </>
            }
          >
            {unlinkError && <FormAlert>{unlinkError}</FormAlert>}
          </Modal>
          <DeleteRecordModal
            open={action.name === "delete" && action.open}
            onOpenChange={(next) => setAction((state) => ({ ...state, open: next }))}
            title={t("deleteTitle", { name: localName(student.full_name, student.name_my, locale) })}
            onConfirm={async () => {
              await deleteStudent.mutateAsync(student.id);
              setDeleted(true);
              onOpenChange(false);
            }}
            returnFocusTo={afterDeleteFocus}
          />
        </>
      )}
    </>
  );
}

/** The record, login and class, then the action buttons. */
function StudentDetails({
  student,
  currentYear,
  onAction,
}: {
  student: Student;
  currentYear: AcademicYear | undefined;
  onAction: (name: Action) => void;
}) {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const day = useDay();
  const enrolled = student.enrollment;
  return (
    <div className="flex flex-col gap-(--space-6)">
      <dl className="grid gap-(--space-4) sm:grid-cols-2">
        <Item label={t("table.admissionNo")}>{student.admission_no}</Item>
        <Item label={t("table.status")}>
          <ToneBadge tone={student.is_active ? "success" : "neutral"}>
            {tCommon(student.is_active ? "status.active" : "status.inactive")}
          </ToneBadge>
        </Item>
        <Item label={t("form.dateOfBirth")}>{day(student.date_of_birth)}</Item>
        <Item label={t("form.gender")}>{tAcademics(`gender.${student.gender}`)}</Item>
        {student.admission_date && <Item label={t("fields.admissionDate")}>{day(student.admission_date)}</Item>}
        <Item label={t("table.login")}>
          {student.user ? (
            <span className="break-all">{student.user.email}</span>
          ) : (
            <span className="text-muted-foreground">{t("noLogin")}</span>
          )}
        </Item>
        <Item
          label={
            currentYear
              ? t("detail.class", { year: localName(currentYear.name, currentYear.name_my, locale) })
              : t("table.class")
          }
          className="sm:col-span-2"
        >
          {enrolled ? (
            <div className="flex flex-col gap-(--space-1)">
              <span className="flex flex-wrap items-center gap-(--space-2)">
                <span className="font-medium">
                  {localName(enrolled.section_name, enrolled.section_name_my, locale)}
                </span>
                {enrolled.roll_no !== null && (
                  <span className="text-muted-foreground">
                    {t("table.rollNo")} {enrolled.roll_no}
                  </span>
                )}
                {enrolled.end_date && <LeavingBadge endDate={enrolled.end_date} />}
              </span>
              <span className="text-muted-foreground">{t("enrol.inClassFrom", { date: day(enrolled.start_date) })}</span>
            </div>
          ) : (
            <span className="text-muted-foreground">
              {currentYear ? t("notEnrolled") : t("detail.noCurrentYear")}
            </span>
          )}
        </Item>
      </dl>

      <div role="group" aria-label={tAcademics("actions.label")} className="flex flex-wrap gap-(--space-2)">
        <Button variant="outline" onClick={() => onAction("edit")} className="px-(--space-4)">
          {tAcademics("actions.edit")}
        </Button>
        {/* Enrolling needs an active student; an existing enrolment can still be moved. */}
        {(enrolled || student.is_active) && (
          <Button variant="outline" onClick={() => onAction("enrol")} className="px-(--space-4)">
            {enrolled ? t("actions.changeSection") : t("actions.enrol")}
          </Button>
        )}
        {/* Works for inactive students too. */}
        {enrolled && currentYear && (
          <Button variant="outline" onClick={() => onAction("leave")} className="px-(--space-4)">
            {enrolled.end_date ? t("leave.editAction") : t("leave.action")}
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => onAction(student.user ? "unlink" : "link")}
          className="px-(--space-4)"
        >
          {student.user ? t("actions.unlinkAccount") : t("actions.linkAccount")}
        </Button>
        <Button variant="destructive" onClick={() => onAction("delete")} className="px-(--space-4)">
          {tAcademics("actions.delete")}
        </Button>
      </div>
      <GuardiansSection student={student} />
    </div>
  );
}

function Item({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-(length:--font-size-caption) text-muted-foreground">{label}</dt>
      <dd className="mt-(--space-1)">{children}</dd>
    </div>
  );
}
