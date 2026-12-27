"use client";

import { Clock } from "lucide-react";
import { useEffect, useRef } from "react";

import { useText } from "../_lib/format";

/** Shown right after submitting. It takes the focus, so it is also read out. */
export function SubmittedNotice() {
  const { t } = useText();
  const notice = useRef<HTMLDivElement>(null);

  useEffect(() => notice.current?.focus(), []);

  return (
    <div
      ref={notice}
      role="status"
      tabIndex={-1}
      className="flex items-start gap-(--space-3) rounded-(--card-radius) bg-(--warning-bg) px-(--space-4) py-(--space-3) text-(--warning) outline-none"
    >
      <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">{t("submitted.sent")}</p>
        <p>{t("submitted.sentHint")}</p>
      </div>
    </div>
  );
}
