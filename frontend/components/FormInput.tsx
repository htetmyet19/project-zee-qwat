"use client";

// Shared labelled text field with hint and error text, wired for screen
// readers (label, aria-invalid, aria-describedby). Spread React Hook Form's
// register() into it: `<FormInput label=".." error={errors.email?.message} {...register("email")} />`.

import { useTranslations } from "next-intl";
import { type ComponentProps, useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface FormInputProps extends Omit<ComponentProps<"input">, "children"> {
  label: string;
  /** Translated error message; marks the field invalid when set. */
  error?: string;
  /** Translated help text under the field. */
  hint?: string;
  /** Adds "(optional)" after the label. */
  optional?: boolean;
  /** Class for the wrapper (label + field + messages). */
  containerClassName?: string;
}

export function FormInput({
  label,
  error,
  hint,
  optional = false,
  id,
  className,
  containerClassName,
  ...inputProps
}: FormInputProps) {
  const t = useTranslations("common");
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-(--space-2)", containerClassName)}>
      <Label htmlFor={inputId}>
        {label}
        {optional && <span className="font-normal text-muted-foreground">{t("optional")}</span>}
      </Label>
      <Input
        id={inputId}
        className={cn("h-(--button-height) rounded-(--button-radius)", className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...inputProps}
      />
      {hint && (
        <p id={hintId} className="text-(length:--font-size-caption) text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-(length:--font-size-caption) text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
