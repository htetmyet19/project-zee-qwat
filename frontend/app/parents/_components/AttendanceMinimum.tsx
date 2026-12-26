import { TriangleAlert } from "lucide-react";

import { useText } from "../_lib/format";
import type { AttendanceSummary } from "../_lib/types";

/** The school minimum, with a warning in words when the rate is below it. */
export function AttendanceMinimum({ summary }: { summary: AttendanceSummary }) {
  const { t } = useText();

  return (
    <>
      <p className="text-muted-foreground">{t("attendance.minimum", { rate: summary.minimumRate })}</p>
      {summary.belowMinimum && (
        <p className="mt-(--space-2) flex items-start gap-(--space-2) rounded-(--button-radius) bg-(--warning-bg) px-(--space-3) py-(--space-2) font-medium text-(--warning)">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("attendance.belowMinimum")}
        </p>
      )}
    </>
  );
}
