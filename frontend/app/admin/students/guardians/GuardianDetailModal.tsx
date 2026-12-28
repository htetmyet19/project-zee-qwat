"use client";

// One guardian, opened from a row of the guardian list: their details, login
// and linked students (relation and badges), with Edit, Link / Unlink login
// and Delete. Each action opens its own dialog on top of this one; this one
// stays open and shows the result (useGuardian is refetched after every
// change). Delete stays disabled while any student is linked: unlinking is
// done from the student's record.

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, type RefObject, useId, useState } from "react";

import { DeleteRecordModal } from "@/components/academics/DeleteRecordModal";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { useDeleteGuardian, useGuardian } from "@/services/guardians";
import type { Guardian } from "@/types/guardians";

import { GuardianFormModal } from "../GuardianFormModal";
import { LinkGuardianAccountModal, UnlinkGuardianAccountModal } from "../LinkGuardianAccountModal";

type Action = "edit" | "linkLogin" | "unlinkLogin" | "delete";

export interface GuardianDetailModalProps {
  /** The guardian to show; the last one stays set while the dialog closes. */
  guardianId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes once the guardian is deleted (their row is gone). */
  afterDeleteFocus: RefObject<HTMLElement | null>;
}

export function GuardianDetailModal({ guardianId, open, onOpenChange, afterDeleteFocus }: GuardianDetailModalProps) {
  const t = useTranslations("admin.guardians");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const query = useGuardian(guardianId);
  const deleteGuardian = useDeleteGuardian();

  // One action dialog at a time. Bumping `key` remounts it, so each opening starts fresh.
  const [action, setAction] = useState<{ name: Action | null; open: boolean; key: number }>({
    name: null,
    open: false,
    key: 0,
  });
  // The email in the unlink question, kept while that dialog closes (the guardian no longer has it).
  const [unlinkEmail, setUnlinkEmail] = useState("");
  const [deleted, setDeleted] = useState(false);

  // A failed refetch keeps the last copy, so the dialog closing after a delete doesn't flash an error.
  const guardian = query.data;

  function openAction(name: Action) {
    if (name === "unlinkLogin") setUnlinkEmail(guardian?.user?.email ?? "");
    setAction((state) => ({ name, open: true, key: state.key + 1 }));
  }

  // The key is passed on its own: React warns about a `key` spread into JSX.
  function actionProps(name: Action) {
    return {
      open: action.name === name && action.open,
      onOpenChange: (next: boolean) => setAction((state) => ({ ...state, open: next })),
    };
  }

  let body: ReactNode;
  if (guardian) {
    body = <GuardianDetails guardian={guardian} onAction={openAction} />;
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

  const name = guardian ? localName(guardian.full_name, guardian.name_my, locale) : "";

  return (
    <>
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title={guardian?.full_name ?? tCommon("loading")}
        description={guardian?.name_my ? <span lang="my">{guardian.name_my}</span> : undefined}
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

      {guardian && (
        <>
          <GuardianFormModal key={`edit-${action.key}`} {...actionProps("edit")} guardian={guardian} />
          <LinkGuardianAccountModal key={`linkLogin-${action.key}`} {...actionProps("linkLogin")} guardian={guardian} />
          <UnlinkGuardianAccountModal
            key={`unlinkLogin-${action.key}`}
            {...actionProps("unlinkLogin")}
            guardianId={guardian.id}
            guardianName={name}
            email={unlinkEmail}
          />
          <DeleteRecordModal
            open={action.name === "delete" && action.open}
            onOpenChange={(next) => setAction((state) => ({ ...state, open: next }))}
            title={t("detail.deleteTitle", { name })}
            onConfirm={async () => {
              await deleteGuardian.mutateAsync(guardian.id);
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

/** The phone, email and login, the linked students, then the action buttons. */
function GuardianDetails({ guardian, onAction }: { guardian: Guardian; onAction: (name: Action) => void }) {
  const t = useTranslations("admin.guardians");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const hintId = useId();
  const linked = guardian.students.length > 0;
  return (
    <div className="flex flex-col gap-(--space-6)">
      <dl className="grid gap-(--space-4) sm:grid-cols-2">
        <Item label={t("fields.phone")}>
          <a href={`tel:${guardian.phone}`} className="text-(--brand-primary) underline-offset-4 hover:underline">
            {guardian.phone}
          </a>
        </Item>
        {guardian.email && (
          <Item label={t("fields.email")}>
            <span className="break-all">{guardian.email}</span>
          </Item>
        )}
        <Item label={t("card.login")}>
          {guardian.user ? (
            <span className="break-all">{guardian.user.email}</span>
          ) : (
            <span className="text-muted-foreground">{t("card.noLogin")}</span>
          )}
        </Item>
      </dl>

      <section className="flex flex-col gap-(--space-3)">
        <h3 className="font-semibold">{t("detail.students")}</h3>
        {linked ? (
          <ul className="flex flex-col gap-(--space-3)">
            {guardian.students.map((student) => (
              <li
                key={student.id}
                className="flex flex-col gap-(--space-2) rounded-(--card-radius) border bg-card p-(--card-padding)"
              >
                <p className="flex flex-wrap items-baseline gap-x-(--space-2)">
                  <span className="font-medium wrap-break-word">
                    {localName(student.full_name, student.name_my, locale)}
                  </span>
                  <span className="text-muted-foreground">{student.admission_no}</span>
                </p>
                <p>{t(`relation.${student.relation}`)}</p>
                <div className="flex flex-wrap gap-(--space-2)">
                  {student.pays_fees && <ToneBadge tone="info">{t("badges.payer")}</ToneBadge>}
                  {student.teachers_may_contact ? (
                    <ToneBadge tone="success">{t("badges.contact")}</ToneBadge>
                  ) : (
                    <ToneBadge tone="neutral">{t("badges.hidden")}</ToneBadge>
                  )}
                  {!student.is_active && <ToneBadge tone="neutral">{tCommon("status.inactive")}</ToneBadge>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("detail.noStudents")}</p>
        )}
      </section>

      <div className="flex flex-col gap-(--space-2)">
        <div role="group" aria-label={tAcademics("actions.label")} className="flex flex-wrap gap-(--space-2)">
          <Button variant="outline" onClick={() => onAction("edit")} className="px-(--space-4)">
            {tAcademics("actions.edit")}
          </Button>
          <Button
            variant="outline"
            onClick={() => onAction(guardian.user ? "unlinkLogin" : "linkLogin")}
            className="px-(--space-4)"
          >
            {guardian.user ? t("actions.unlinkLogin") : t("actions.linkLogin")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => onAction("delete")}
            disabled={linked}
            aria-describedby={linked ? hintId : undefined}
            className="px-(--space-4)"
          >
            {tAcademics("actions.delete")}
          </Button>
        </div>
        {linked && (
          <p id={hintId} className="text-(length:--font-size-caption) text-muted-foreground">
            {t("detail.deleteHint")}
          </p>
        )}
      </div>
    </div>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-(length:--font-size-caption) text-muted-foreground">{label}</dt>
      <dd className="mt-(--space-1)">{children}</dd>
    </div>
  );
}
