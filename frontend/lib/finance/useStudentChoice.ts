"use client";
import { useState } from "react";
import type { Ref } from "./i18n";

/** Lets a page load the invoices or receipts of the student chosen inside a form. */
export function useStudentChoice() {
  const [id, setId] = useState<number | null>(null);
  return {
    id,
    clear: () => setId(null),
    watch: (student: Ref | null | undefined) => {
      const next = student?.id ?? null;
      if (next !== id) queueMicrotask(() => setId(next));
    },
  };
}
