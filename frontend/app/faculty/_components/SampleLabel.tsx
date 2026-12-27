"use client";

import { useTranslations } from "next-intl";

import { useSampleReset } from "@/app/faculty/_lib/api";

/** Says on every page that this is sample data. PR 2: delete. */
export function SampleLabel() {
  const t = useTranslations("faculty");
  useSampleReset();
  return (
    <p className="mb-(--space-4) w-fit rounded-(--button-radius) bg-(--neutral-bg) px-(--space-3) py-(--space-1) text-(length:--font-size-caption) text-(--neutral)">
      {t("sampleData")}
    </p>
  );
}
