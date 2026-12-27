import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";

interface ControlProps {
  id: string;
  name: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

/** A label, its control, a hint and an error. The hint and error are read out with the control. */
export function FormField({
  name,
  label,
  hint,
  error,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: (control: ControlProps) => ReactNode;
}) {
  const id = `pay-${name}`;
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-(--space-2)">
      <Label id={`${id}-label`} htmlFor={id}>
        {label}
      </Label>
      {children({
        id,
        name,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="font-medium text-(--error)">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
