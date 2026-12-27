"use client";

// The user form's fields and API-error handling, shared by the "Create user"
// modal and the user detail page's Details tab.

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Controller, type FieldPath, type UseFormReturn, type UseFormSetError } from "react-hook-form";

import { FormInput } from "@/components/FormInput";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { LANGUAGES } from "@/lib/locale";
import { SCHOOL_ROLES } from "@/lib/roles";
import { apiErrorToFieldErrors, ruleMessageKey, type UserFormInput, type UserFormValues } from "@/lib/user-form";

export type UserForm = UseFormReturn<UserFormInput, unknown, UserFormValues>;

const FORM_FIELDS = ["email", "full_name", "phone", "role", "preferred_language"] as const;
type FormField = (typeof FORM_FIELDS)[number];

function isFormField(name: string): name is FormField {
  return (FORM_FIELDS as readonly string[]).includes(name);
}

/** Shows a backend business-rule message in the UI language; unknown messages are shown as sent. */
export function useRuleMessage(): (detail: string) => string {
  const t = useTranslations("admin.users.rules");
  return (detail) => {
    const key = ruleMessageKey(detail);
    return key ? t(key) : detail;
  };
}

/**
 * Puts an error from saving the user form onto the form: DRF field errors on
 * their fields and the duplicate-email rule on Email. Returns the text for the
 * form's alert: other rules (translated) and messages for fields the form
 * doesn't have, `fallback` when the error says nothing usable (network error,
 * HTML 500 page), or `null` when everything was placed on a field.
 */
export function placeServerErrors(
  error: unknown,
  setError: UseFormSetError<UserFormInput>,
  ruleMessage: (detail: string) => string,
  fallback: string,
): string | null {
  if (!(error instanceof ApiError)) {
    return fallback;
  }
  const { form, fields } = apiErrorToFieldErrors(error);
  const unplaced: string[] = [];
  for (const [name, message] of Object.entries(fields)) {
    if (isFormField(name)) {
      setError(name, { type: "server", message }, { shouldFocus: true });
    } else {
      unplaced.push(message);
    }
  }
  if (form && ruleMessageKey(form) === "duplicateEmail") {
    // Belongs next to the field the admin has to change.
    setError("email", { type: "server", message: form }, { shouldFocus: true });
  } else if (form) {
    unplaced.unshift(ruleMessage(form));
  }
  if (unplaced.length > 0) {
    return unplaced.join(" ");
  }
  return !form && Object.keys(fields).length === 0 ? fallback : null;
}

export interface UserFormFieldsProps {
  form: UserForm;
  /** The admin is editing their own account: the role can't change (the backend refuses too). */
  roleLocked?: boolean;
}

export function UserFormFields({ form, roleLocked = false }: UserFormFieldsProps) {
  const t = useTranslations("admin.users");
  const tRoles = useTranslations("roles");
  const tLanguages = useTranslations("language");
  const ruleMessage = useRuleMessage();
  const roleLabelId = useId();
  const languageLabelId = useId();
  const {
    register,
    control,
    formState: { errors },
  } = form;

  // Zod messages are keys under form.errors; server messages are shown as sent
  // unless they're a known business rule.
  function fieldError(name: FieldPath<UserFormInput>): string | undefined {
    const message = errors[name]?.message;
    if (!message) return undefined;
    return t.has(`form.errors.${message}`) ? t(`form.errors.${message}`) : ruleMessage(message);
  }

  const roleDescribedBy =
    [errors.role ? `${roleLabelId}-error` : null, roleLocked ? `${roleLabelId}-hint` : null].filter(Boolean).join(" ") ||
    undefined;

  return (
    <>
      <FormInput label={t("form.fullName")} autoComplete="off" error={fieldError("full_name")} {...register("full_name")} />
      <FormInput
        label={t("form.email")}
        type="email"
        autoComplete="off"
        error={fieldError("email")}
        {...register("email")}
      />
      <FormInput
        label={t("form.phone")}
        type="tel"
        autoComplete="off"
        optional
        error={fieldError("phone")}
        {...register("phone")}
      />
      <div className="grid gap-(--space-4) sm:grid-cols-2">
        <Controller
          control={control}
          name="role"
          render={({ field }) => (
            <div className="flex flex-col gap-(--space-2)">
              <Label id={roleLabelId}>{t("form.role")}</Label>
              <Select value={field.value ?? ""} onValueChange={field.onChange} name={field.name} disabled={roleLocked}>
                <SelectTrigger
                  ref={field.ref}
                  onBlur={field.onBlur}
                  aria-labelledby={roleLabelId}
                  aria-invalid={errors.role ? true : undefined}
                  aria-describedby={roleDescribedBy}
                  className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height)"
                >
                  <SelectValue placeholder={t("form.rolePlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {SCHOOL_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {tRoles(role)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {roleLocked && (
                <p id={`${roleLabelId}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
                  {t("rules.ownRole")}
                </p>
              )}
              {errors.role && (
                <p id={`${roleLabelId}-error`} className="text-(length:--font-size-caption) text-destructive">
                  {fieldError("role")}
                </p>
              )}
            </div>
          )}
        />
        <Controller
          control={control}
          name="preferred_language"
          render={({ field }) => (
            <div className="flex flex-col gap-(--space-2)">
              <Label id={languageLabelId}>{t("form.language")}</Label>
              <Select value={field.value} onValueChange={field.onChange} name={field.name}>
                <SelectTrigger
                  ref={field.ref}
                  onBlur={field.onBlur}
                  aria-labelledby={languageLabelId}
                  aria-invalid={errors.preferred_language ? true : undefined}
                  aria-describedby={errors.preferred_language ? `${languageLabelId}-error` : undefined}
                  className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height)"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map(({ locale, label }) => (
                    <SelectItem key={locale} value={locale}>
                      {tLanguages(label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.preferred_language && (
                <p id={`${languageLabelId}-error`} className="text-(length:--font-size-caption) text-destructive">
                  {fieldError("preferred_language")}
                </p>
              )}
            </div>
          )}
        />
      </div>
    </>
  );
}

/** The inline alert above the user form (business rules and other form-level errors). */
export function FormAlert({ children }: { children: string }) {
  return (
    <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-2) text-(--error)">
      {children}
    </p>
  );
}
