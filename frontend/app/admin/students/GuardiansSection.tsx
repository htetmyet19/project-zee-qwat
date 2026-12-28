"use client";

// The Guardians section of a student's detail dialog: one card per guardian
// (relation, phone, badges, login, the other children they look after), with
// the actions on each, and "Add guardian". Each action opens its own dialog on
// top; the links are refetched after every change.

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { FormAlert } from "@/components/academics/form-errors";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { useDeleteGuardianLink, useGuardianLinks } from "@/services/guardians";
import type { Student } from "@/types/api";
import type { GuardianLink } from "@/types/guardians";

import { GuardianFormModal } from "./GuardianFormModal";
import { GuardianLinkModal, nameList } from "./GuardianLinkModal";
import { useGuardianText } from "./guardian-text";
import { LinkGuardianAccountModal, UnlinkGuardianAccountModal } from "./LinkGuardianAccountModal";

type Action = "add" | "editLink" | "editDetails" | "linkLogin" | "unlinkLogin" | "unlink";

export function GuardiansSection({ student }: { student: Student }) {
  const t = useTranslations("admin.guardians");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const text = useGuardianText();
  const query = useGuardianLinks({ student: student.id });
  const unlink = useDeleteGuardianLink();

  // One dialog at a time. The link is kept as it was when the dialog opened, so
  // the dialog's text doesn't change while it closes; bumping `key` remounts it.
  const [action, setAction] = useState<{ name: Action | null; link: GuardianLink | null; open: boolean; key: number }>({
    name: null,
    link: null,
    open: false,
    key: 0,
  });
  const [unlinkError, setUnlinkError] = useState<string | null>(null);

  const links = query.data?.results ?? [];
  const studentName = localName(student.full_name, student.name_my, locale);

  function openAction(name: Action, link: GuardianLink | null = null) {
    setUnlinkError(null);
    setAction((state) => ({ name, link, open: true, key: state.key + 1 }));
  }

  function setOpen(next: boolean) {
    setAction((state) => ({ ...state, open: next }));
  }

  function actionProps(name: Action) {
    return { open: action.name === name && action.open, onOpenChange: setOpen };
  }

  async function confirmUnlink(link: GuardianLink) {
    setUnlinkError(null);
    try {
      await unlink.mutateAsync(link.id);
      setOpen(false);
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
  if (query.isError) {
    body = (
      <EmptyState
        title={t("section.loadError")}
        role="alert"
        className="py-(--space-4)"
        action={
          <Button variant="outline" onClick={() => query.refetch()} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        }
      />
    );
  } else if (!query.data) {
    body = <Loading />;
  } else if (links.length === 0) {
    body = <p className="text-muted-foreground">{t("section.empty")}</p>;
  } else {
    body = (
      <ul className="flex flex-col gap-(--space-3)">
        {links.map((link) => (
          <GuardianCard key={link.id} link={link} onAction={openAction} />
        ))}
      </ul>
    );
  }

  const current = action.link;
  const guardian = current?.guardian_detail;

  return (
    <section aria-labelledby={`guardians-${student.id}`} className="flex flex-col gap-(--space-3)">
      <div className="flex flex-wrap items-center justify-between gap-(--space-2)">
        <div className="flex flex-wrap items-center gap-(--space-2)">
          <h3 id={`guardians-${student.id}`} className="font-semibold">
            {t("section.title")}
          </h3>
          {links.length > 0 && !links.some((link) => link.pays_fees) && (
            <ToneBadge tone="warning">{t("badges.noPayer")}</ToneBadge>
          )}
        </div>
        {/* Waits for the links: the dialog pre-ticks "Pays the fees" only when no current link pays. */}
        <Button
          variant="outline"
          onClick={() => openAction("add")}
          disabled={!query.data}
          className="px-(--space-4)"
        >
          {t("section.add")}
        </Button>
      </div>
      {body}

      <GuardianLinkModal key={`add-${action.key}`} {...actionProps("add")} student={student} links={links} />
      {current && guardian && (
        <>
          <GuardianLinkModal key={`editLink-${action.key}`} {...actionProps("editLink")} student={student} links={links} link={current} />
          <GuardianFormModal key={`editDetails-${action.key}`} {...actionProps("editDetails")} guardian={guardian} />
          <LinkGuardianAccountModal key={`linkLogin-${action.key}`} {...actionProps("linkLogin")} guardian={guardian} />
          <UnlinkGuardianAccountModal
            key={`unlinkLogin-${action.key}`}
            {...actionProps("unlinkLogin")}
            guardianId={guardian.id}
            guardianName={localName(guardian.full_name, guardian.name_my, locale)}
            email={guardian.user?.email ?? ""}
          />
          <Modal
            open={action.name === "unlink" && action.open}
            onOpenChange={(next) => {
              if (!next && unlink.isPending) return;
              setOpen(next);
            }}
            title={t("unlinkLink.title", {
              guardian: localName(guardian.full_name, guardian.name_my, locale),
              student: studentName,
            })}
            description={t("unlinkLink.description")}
            size="sm"
            hideCloseButton={unlink.isPending}
            footer={
              <>
                <Button variant="outline" onClick={() => setOpen(false)} disabled={unlink.isPending} className="px-(--space-4)">
                  {tCommon("cancel")}
                </Button>
                <Button onClick={() => confirmUnlink(current)} disabled={unlink.isPending} className="px-(--space-4)">
                  {unlink.isPending ? t("unlinkLink.unlinking") : t("actions.unlink")}
                </Button>
              </>
            }
          >
            {current.pays_fees && <p className="font-medium">{t("unlinkLink.payerWarning", { student: studentName })}</p>}
            {unlinkError && <FormAlert>{unlinkError}</FormAlert>}
          </Modal>
        </>
      )}
    </section>
  );
}

/** One guardian of the student, with the actions on them. */
function GuardianCard({ link, onAction }: { link: GuardianLink; onAction: (name: Action, link: GuardianLink) => void }) {
  const t = useTranslations("admin.guardians");
  const locale = useLocale();
  const guardian = link.guardian_detail;
  const name = localName(guardian.full_name, guardian.name_my, locale);
  return (
    <li className="flex flex-col gap-(--space-3) rounded-(--card-radius) border bg-card p-(--card-padding)">
      <div className="flex min-w-0 flex-col gap-(--space-1)">
        <p className="flex flex-wrap items-baseline gap-x-(--space-2)">
          <span className="font-medium wrap-break-word">{name}</span>
          <span className="text-muted-foreground">{t(`relation.${link.relation}`)}</span>
        </p>
        <a href={`tel:${guardian.phone}`} className="w-fit text-(--brand-primary) underline-offset-4 hover:underline">
          {guardian.phone}
        </a>
        {guardian.email && <span className="break-all">{guardian.email}</span>}
      </div>
      <div className="flex flex-wrap gap-(--space-2)">
        {link.pays_fees && <ToneBadge tone="info">{t("badges.payer")}</ToneBadge>}
        {link.teachers_may_contact ? (
          <ToneBadge tone="success">{t("badges.contact")}</ToneBadge>
        ) : (
          <ToneBadge tone="neutral">{t("badges.hidden")}</ToneBadge>
        )}
      </div>
      <p>
        <span className="text-muted-foreground">{t("card.login")}: </span>
        {guardian.user ? (
          <span className="break-all">{guardian.user.email}</span>
        ) : (
          <span className="text-muted-foreground">{t("card.noLogin")}</span>
        )}
      </p>
      {link.other_students.length > 0 && (
        <p className="wrap-break-word text-muted-foreground">
          {t("card.siblings", { names: nameList(link.other_students, locale) })}
        </p>
      )}
      <div role="group" aria-label={t("actions.label", { name })} className="flex flex-wrap gap-(--space-2)">
        <Button variant="outline" onClick={() => onAction("editLink", link)} className="px-(--space-4)">
          {t("actions.editLink")}
        </Button>
        <Button variant="outline" onClick={() => onAction("editDetails", link)} className="px-(--space-4)">
          {t("actions.editDetails")}
        </Button>
        <Button
          variant="outline"
          onClick={() => onAction(guardian.user ? "unlinkLogin" : "linkLogin", link)}
          className="px-(--space-4)"
        >
          {guardian.user ? t("actions.unlinkLogin") : t("actions.linkLogin")}
        </Button>
        <Button variant="outline" onClick={() => onAction("unlink", link)} className="px-(--space-4)">
          {t("actions.unlink")}
        </Button>
      </div>
    </li>
  );
}
