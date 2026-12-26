"use client";

// One accessible form for every Faculty workflow: React Hook Form + Zod in the
// browser, then Django's answer shown next to the field it belongs to.
// Validation messages are error codes, translated when shown, so switching
// language also translates errors that are already on screen.

import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useId, useState } from "react";
import { type FieldValues, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUnsavedWarning } from "@/app/faculty/_lib/hooks/use-unsaved-warning";
import { parseMark } from "@/app/faculty/_lib/marks";
import { type FacultyError, readError } from "@/app/faculty/_lib/errors";
import { uploadFile } from "@/app/faculty/_lib/api";
import type { FileRef } from "@/app/faculty/_lib/types";

import { Message, Select, Textarea, TextInput } from "./ui";

export interface FieldSpec {
  name: string;
  label: string;
  type?: "text" | "textarea" | "select" | "date" | "datetime-local" | "number" | "password" | "file";
  /** Default true. */
  required?: boolean;
  maxLength?: number;
  /** Largest number allowed (type "number"). */
  max?: number;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: string;
  autoComplete?: string;
  /** The file that is already attached (type "file"). */
  current?: FileRef | null;
}

type Values = Record<string, string | FileList | undefined>;
export type Payload = Record<string, string | null>;

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_TYPES = ".pdf,.png,.jpg,.jpeg,.docx,.pptx";

function schemaFor(fields: FieldSpec[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const { name, type = "text", required = true, maxLength = 160, max, current } of fields) {
    if (type === "file") {
      shape[name] = z.any().superRefine((files: FileList | undefined, context) => {
        const file = files?.[0];
        if (!file && required && !current) {
          context.addIssue({ code: "custom", message: "required" });
        } else if (file && file.size > MAX_FILE_BYTES) {
          context.addIssue({ code: "custom", message: "file_too_large" });
        }
      });
      continue;
    }
    const text = type === "password" ? z.string() : z.string().trim();
    let rule: z.ZodType = text.max(maxLength, "too_long");
    if (required) {
      rule = text.min(1, "required").max(maxLength, "too_long");
    }
    if (type === "number") {
      rule = text.superRefine((value, context) => {
        const result = parseMark(value, { max_mark: max ?? 9999, decimal_places: 2 });
        if ("error" in result && (required || result.error !== "required")) {
          context.addIssue({ code: "custom", message: result.error });
        }
      });
    }
    shape[name] = rule;
  }
  return z.object(shape);
}

export function FacultyForm({
  fields: fieldsOrFunction,
  defaults = {},
  submitLabel,
  second,
  onSubmit,
  onDone,
  successText,
  children,
  resetOnSuccess = true,
}: {
  /** A list, or a function of the current values when one field decides which others show. */
  fields: FieldSpec[] | ((values: Record<string, string>) => FieldSpec[]);
  defaults?: Record<string, string>;
  submitLabel: string;
  /** Another way to submit the same form, e.g. "Save draft" beside "Publish". */
  second?: { label: string; action: string };
  /** `action` is "submit" or `second.action`. File fields arrive as an uploaded file ID (or null). */
  onSubmit: (payload: Payload, action: string) => Promise<unknown>;
  onDone?: () => void;
  successText?: string;
  children?: ReactNode;
  resetOnSuccess?: boolean;
}) {
  const { t, common, errorText, date, dateTime } = useFacultyFormat();
  const formId = useId();
  const [failure, setFailure] = useState<FacultyError | null>(null);
  const [done, setDone] = useState(false);
  // Each file is uploaded once, even if the rest of the form has to be corrected.
  const [uploaded] = useState(() => new Map<File, string>());

  const listFields = (values: FieldValues) =>
    typeof fieldsOrFunction === "function" ? fieldsOrFunction(values as Record<string, string>) : fieldsOrFunction;

  const form = useForm<Values>({
    defaultValues: defaults,
    resolver: (values, context, options) =>
      zodResolver(schemaFor(listFields(values)) as z.ZodType<Values, Values>)(values, context, options),
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const values: Record<string, unknown> = { ...defaults, ...useWatch({ control: form.control }) };
  const fields = listFields(values);
  useUnsavedWarning(isDirty);

  async function submit(values: Values, action: string) {
    setFailure(null);
    setDone(false);
    const shown = listFields(values);
    try {
      const payload: Payload = {};
      for (const field of shown) {
        const value = values[field.name];
        if (field.type === "file") {
          const file = value instanceof FileList ? value[0] : undefined;
          if (file && !uploaded.has(file)) {
            uploaded.set(file, (await uploadFile(file)).id);
          }
          payload[field.name] = file ? uploaded.get(file)! : (field.current?.id ?? null);
        } else {
          payload[field.name] = (value as string | undefined) ?? "";
        }
      }
      await onSubmit(payload, action);
    } catch (error) {
      const problem = readError(error);
      let focused = false;
      let unmatched = Object.keys(problem.fields).length === 0;
      for (const [name, code] of Object.entries(problem.fields)) {
        const target = shown.find((field) => field.name === name || field.name === `${name}_id`);
        if (target) {
          form.setError(target.name, { message: code }, { shouldFocus: !focused });
          focused = true;
        } else {
          unmatched = true;
        }
      }
      setFailure(unmatched || problem.code !== "validation_failed" ? problem : { ...problem, code: "check_fields" });
      return;
    }
    if (resetOnSuccess) {
      form.reset(defaults);
    } else {
      form.reset(values);
    }
    setDone(true);
    onDone?.();
  }

  const run = (action: string) => form.handleSubmit((values) => submit(values, action));

  return (
    <form noValidate onSubmit={run("submit")} className="flex flex-col gap-(--space-4)">
      {children}
      {fields.map((field) => {
        const id = `${formId}-${field.name}`;
        const message = errors[field.name]?.message;
        const hint = field.type === "file" ? (field.hint ?? t("form.fileHint")) : field.hint;
        const props = {
          id,
          disabled: isSubmitting,
          "aria-invalid": message ? true : undefined,
          "aria-required": field.required !== false,
          "aria-describedby": [message && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined,
          ...form.register(field.name),
        };
        return (
          <div key={field.name} className="flex flex-col gap-(--space-2)">
            <Label htmlFor={id} className="block leading-normal">
              {field.label}
              {field.required === false && (
                <span className="ml-(--space-1) font-normal text-muted-foreground">{common("optional")}</span>
              )}
            </Label>
            {field.type === "textarea" ? (
              <Textarea {...props} />
            ) : field.type === "select" ? (
              <Select {...props}>
                <option value="">{t("form.choose")}</option>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            ) : (
              <TextInput
                {...props}
                type={field.type === "number" ? "text" : (field.type ?? "text")}
                inputMode={field.type === "number" ? "decimal" : undefined}
                accept={field.type === "file" ? FILE_TYPES : undefined}
                min={field.min}
                autoComplete={field.autoComplete ?? "off"}
                className={field.type === "file" ? "py-(--space-2)" : undefined}
              />
            )}
            {/* Browsers write dates in different orders, so say the chosen one in words. */}
            {field.type === "date" && /^\d{4}-\d\d-\d\d$/.test(String(values[field.name])) && (
              <p className="font-medium">{date(String(values[field.name]))}</p>
            )}
            {field.type === "datetime-local" && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(values[field.name])) && (
              <p className="font-medium">{dateTime(String(values[field.name]))}</p>
            )}
            {field.current && (
              <p className="text-muted-foreground">{t("form.currentFile", { name: field.current.name })}</p>
            )}
            {hint && (
              <p id={`${id}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
                {hint}
              </p>
            )}
            {message && (
              <p id={`${id}-error`} className="font-medium text-destructive">
                {errorText(message, { max: field.max ?? 0, mb: 5, ...failure?.params })}
              </p>
            )}
          </div>
        );
      })}
      {failure && <Message tone="error">{errorText(failure.code, failure.params)}</Message>}
      {done && successText && <Message tone="success">{successText}</Message>}
      <div className="flex flex-wrap gap-(--space-3)">
        <Button type="submit" disabled={isSubmitting} className="h-11 px-(--space-4) md:h-(--button-height)">
          {isSubmitting ? t("state.saving") : submitLabel}
        </Button>
        {second && (
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={run(second.action)}
            className="h-11 px-(--space-4) md:h-(--button-height)"
          >
            {second.label}
          </Button>
        )}
      </div>
    </form>
  );
}
