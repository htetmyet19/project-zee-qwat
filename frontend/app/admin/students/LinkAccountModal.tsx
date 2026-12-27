"use client";

// Link a student-role login to a student record. The picker lists only the
// accounts the API accepts: active student accounts not linked to anyone.
// With none, it points to Users, where student accounts are created. The
// student's detail dialog remounts it (React `key`) each time it opens.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";

import { FormAlert, useAcademicText } from "@/components/academics/form-errors";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import { useAccountOptions, useLinkAccount } from "@/services/students";
import type { Student } from "@/types/api";

export interface LinkAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Student;
}

export function LinkAccountModal({ open, onOpenChange, student }: LinkAccountModalProps) {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const text = useAcademicText();
  const options = useAccountOptions(open);
  const link = useLinkAccount();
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
      setUserError(tAcademics("errors.required"));
      return;
    }
    try {
      await link.mutateAsync({ id: student.id, user });
      onOpenChange(false);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setFormError(tAcademics("saveFailed"));
        return;
      }
      // `user` goes on the picker; anything else (detail, other fields) in the alert, never dropped.
      const { form, fields } = apiErrorToFieldErrors(error);
      const { user: onUser, ...others } = fields;
      if (onUser) setUserError(text(onUser));
      const rest = [form, ...Object.values(others)].filter((message): message is string => Boolean(message));
      if (rest.length > 0) {
        setFormError(rest.map(text).join(" "));
      } else if (!onUser) {
        setFormError(tAcademics("saveFailed"));
      }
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
        title={t("link.loadError")}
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
        title={t("link.none")}
        role="status"
        className="py-(--space-4)"
        action={
          <Button variant="outline" asChild className="px-(--space-4)">
            <Link href="/admin/users">{t("link.goToUsers")}</Link>
          </Button>
        }
      />
    );
  } else {
    body = (
      <form id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-(--space-4)">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="flex flex-col gap-(--space-2)">
          <Label htmlFor={selectId}>{t("link.account")}</Label>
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
              {t("link.choose")}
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
      title={t("link.title")}
      description={t("link.description", { name: student.full_name })}
      hideCloseButton={link.isPending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={link.isPending} className="px-(--space-4)">
            {canSubmit ? tCommon("cancel") : tCommon("close")}
          </Button>
          {canSubmit && (
            <Button type="submit" form={formId} disabled={link.isPending} className="px-(--space-4)">
              {link.isPending ? t("link.linking") : t("actions.linkAccount")}
            </Button>
          )}
        </>
      }
    >
      {body}
    </Modal>
  );
}
