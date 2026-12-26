"use client";

// The Details tab: the user form (same fields and validation as "Create
// user"), saving only what changed.

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { type UserFormInput, type UserFormValues, userFormSchema } from "@/lib/user-form";
import { useUpdateUser } from "@/services/admin-users";
import type { SchoolUser, SchoolUserPatch } from "@/types/api";

import { FormAlert, placeServerErrors, UserFormFields, useRuleMessage } from "../UserFormFields";

function toFormValues(user: SchoolUser): UserFormInput {
  return {
    email: user.email,
    full_name: user.full_name,
    phone: user.phone,
    role: user.role,
    preferred_language: user.preferred_language,
  };
}

/** The fields whose (trimmed) value differs from the saved user: the PATCH body. */
export function changedFields(user: SchoolUser, values: UserFormValues): SchoolUserPatch {
  const next: Required<SchoolUserPatch> = { ...values, phone: values.phone ?? "" };
  const changes: SchoolUserPatch = {};
  for (const key of Object.keys(next) as (keyof SchoolUserPatch)[]) {
    if (next[key] !== user[key]) {
      Object.assign(changes, { [key]: next[key] });
    }
  }
  return changes;
}

export interface UserDetailsFormProps {
  user: SchoolUser;
  /** The admin's own account: the role can't be changed. */
  roleLocked: boolean;
}

export function UserDetailsForm({ user, roleLocked }: UserDetailsFormProps) {
  const t = useTranslations("admin.users.detail.form");
  const ruleMessage = useRuleMessage();
  const updateUser = useUpdateUser(user.id);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // A pending user's activation link is tied to their email: changing it
  // cancels the link, so the admin must hand out a new one.
  const [linkCancelled, setLinkCancelled] = useState(false);

  const form = useForm<UserFormInput, unknown, UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: toFormValues(user),
  });
  const { isDirty } = form.formState;

  async function onSubmit(values: UserFormValues) {
    setFormError(null);
    setSaved(false);
    setLinkCancelled(false);
    const changes = changedFields(user, values);
    if (Object.keys(changes).length === 0) {
      // Only spaces were added around a value: nothing to save.
      form.reset(toFormValues(user));
      return;
    }
    try {
      const updated = await updateUser.mutateAsync(changes);
      form.reset(toFormValues(updated));
      setSaved(true);
      setLinkCancelled(user.status === "pending" && updated.email !== user.email);
    } catch (error) {
      setFormError(placeServerErrors(error, form.setError, ruleMessage, t("failed")));
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-(--space-4)">
      {formError && <FormAlert>{formError}</FormAlert>}
      {linkCancelled && (
        <div
          role="status"
          className="flex gap-(--space-2) rounded-(--button-radius) bg-(--warning-bg) px-(--space-3) py-(--space-2) text-(--warning)"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>{t("linkCancelled")}</p>
        </div>
      )}
      <UserFormFields form={form} roleLocked={roleLocked} />
      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-end">
        <p role="status" className="flex items-center gap-(--space-1) text-(--success) empty:hidden">
          {saved && !isDirty && (
            <>
              <Check aria-hidden className="size-4" />
              {t("saved")}
            </>
          )}
        </p>
        <Button type="submit" disabled={!isDirty || updateUser.isPending} className="px-(--space-4)">
          {updateUser.isPending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
