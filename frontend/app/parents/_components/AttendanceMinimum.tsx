import { TriangleAlert } from "lucide-react";

import { useText } from "../_lib/format";
import type { YearAttendance } from "../_lib/types";

/** The school minimum, with a warning in words when the year so far is below it. */
export function AttendanceMinimum({ year }: { year: YearAttendance }) {
  const { t } = useText();

  return (
    <>
      <p className="text-muted-foreground">{t("attendance.minimum", { rate: year.minimumRate })}</p>
      {year.belowMinimum && (
        <p className="mt-(--space-2) flex items-start gap-(--space-2) rounded-(--button-radius) bg-(--warning-bg) px-(--space-3) py-(--space-2) font-medium text-(--warning)">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("attendance.belowMinimum")}
        </p>
      )}
    </>
  );
}
