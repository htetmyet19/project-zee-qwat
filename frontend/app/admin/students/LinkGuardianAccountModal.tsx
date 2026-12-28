"use client";

// Link a parent login to a guardian, or unlink it. The picker lists only the
// accounts the API accepts: active parent accounts of this school with no
// guardian record. With none, it points to Users, where parent accounts are
// created. Each opener remounts these dialogs (React `key`) each time they open.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";

import { FormAlert } from "@/components/academics/form-errors";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { useGuardianAccountOptions, useLinkGuardianAccount, useUnlinkGuardianAccount } from "@/services/guardians";
import type { GuardianDetail } from "@/types/guardians";

import { useGuardianText } from "./guardian-text";

/** The text for a failed request: its message in the UI language, else the generic failure. */
function useFailureText(): (error: unknown) => string {
  const tAcademics = useTranslations("admin.academics");
  const text = useGuardianText();
  return (error) => {
    if (error instanceof ApiError) {
      const { form, fields } = apiErrorToFieldErrors(error);
      const message = form ?? Object.values(fields)[0];
      if (message) return text(message);
    }
    return tAcademics("saveFailed");
  };
}

export interface LinkGuardianAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  guardian: Pick<GuardianDetail, "id" | "full_name">;
}

export function LinkGuardianAccountModal({ open, onOpenChange, guardian }: LinkGuardianAccountModalProps) {
  const t = useTranslations("admin.guardians");
  const tStudents = useTranslations("admin.students");
  const tCommon = useTranslations("common");
  const text = useGuardianText();
  const failureText = useFailureText();
  const options = useGuardianAccountOptions(open);
  const link = useLinkGuardianAccount();
  const [user, setUser] = useState<number | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const selectId = useId();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setUserError(null);
    if (user === null) {
      setUserError(text("required"));
      return;
    }
    try {
      await link.mutateAsync({ id: guardian.id, user });
      onOpenChange(false);
    } catch (error) {
      // `user` goes on the picker; anything else (detail, other fields) in the alert, never dropped.
      if (error instanceof ApiError) {
        const { form, fields } = apiErrorToFieldErrors(error);
        const { user: onUser, ...others } = fields;
        const rest = [form, ...Object.values(others)].filter((message): message is string => Boolean(message));
        if (onUser) setUserError(text(onUser));
        if (rest.length > 0) setFormError(rest.map(text).join(" "));
        if (onUser || rest.length > 0) return;
      }
      setFormError(failureText(error));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && link.isPending) return;
    onOpenChange(next);
  }

  const accounts = options.data ?? [];
  const canSubmit = options.isSuccess && accounts.length > 0;

  let body;
  if (options.isPending) {
    body = <Loading />;
  } else if (options.isError) {
    body = (
      <EmptyState
        title={t("account.loadError")}
        role="alert"
        className="py-(--space-4)"
        action={
          <Button variant="outline" onClick={() => options.refetch()} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        }
      />
    );
  } else if (accounts.length === 0) {
    body = (
      <EmptyState
        title={t("account.none")}
        role="status"
        className="py-(--space-4)"
        action={
          <Button variant="outline" asChild className="px-(--space-4)">
            <Link href="/admin/users">{tStudents("link.goToUsers")}</Link>
          </Button>
        }
      />
    );
  } else {
    body = (
      <form id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="flex flex-col gap-(--space-2)">
          <Label htmlFor={selectId}>{t("account.account")}</Label>
          <select
            id={selectId}
            value={user === null ? "" : String(user)}
            onChange={(event) => {
              setUser(event.target.value === "" ? null : Number(event.target.value));
              setUserError(null);
            }}
            aria-invalid={userError ? true : undefined}
            aria-describedby={userError ? `${selectId}-error` : undefined}
            className={nativeSelectClassName}
          >
            <option value="" disabled>
              {tStudents("link.choose")}
            </option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.full_name} ({account.email})
              </option>
            ))}
          </select>
          {userError && (
            <p id={`${selectId}-error`} className="text-(length:--font-size-caption) text-destructive">
              {userError}
            </p>
          )}
        </div>
      </form>
    );
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={t("account.title")}
      description={t("account.description", { name: guardian.full_name })}
      hideCloseButton={link.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={link.isPending} className="px-(--space-4)">
            {canSubmit ? tCommon("cancel") : tCommon("close")}
          </Button>
          {canSubmit && (
            <Button type="submit" form={formId} disabled={link.isPending} className="px-(--space-4)">
              {link.isPending ? tStudents("link.linking") : t("actions.linkLogin")}
            </Button>
          )}
        </>
      }
    >
      {body}
    </Modal>
  );
}

export interface UnlinkGuardianAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  guardianId: number;
  /** Shown in the question, by the display rule. */
  guardianName: string;
  /** The login's email, captured when the dialog opens (the guardian no longer has it once unlinked). */
  email: string;
}

export function UnlinkGuardianAccountModal({
  open,
  onOpenChange,
  guardianId,
  guardianName,
  email,
}: UnlinkGuardianAccountModalProps) {
  const t = useTranslations("admin.guardians");
  const tStudents = useTranslations("admin.students");
  const tCommon = useTranslations("common");
  const failureText = useFailureText();
  const unlink = useUnlinkGuardianAccount();
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setError(null);
    try {
      await unlink.mutateAsync(guardianId);
      onOpenChange(false);
    } catch (failure) {
      setError(failureText(failure));
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && unlink.isPending) return;
    onOpenChange(next);
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={tStudents("unlink.title", { email })}
      description={tStudents("unlink.description", { name: guardianName })}
      size="sm"
      hideCloseButton={unlink.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={unlink.isPending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          <Button onClick={confirm} disabled={unlink.isPending} className="px-(--space-4)">
            {unlink.isPending ? tStudents("unlink.unlinking") : t("actions.unlinkLogin")}
          </Button>
        </>
      }
    >
      {error && <FormAlert>{error}</FormAlert>}
    </Modal>
  );
}
