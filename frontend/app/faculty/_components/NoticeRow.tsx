"use client";

import type { ReactNode } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import type { NoticeItem } from "@/app/faculty/_lib/types";

import { Row, Status, Written } from "./ui";

export function NoticeRow({
  notice,
  showStatus,
  children,
}: {
  notice: NoticeItem;
  showStatus?: boolean;
  children?: ReactNode;
}) {
  const { t, name, className, date } = useFacultyFormat();
  return (
    <Row className="items-start">
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="font-semibold">{name(notice.title)}</h3>
        <Written>{name(notice.body)}</Written>
        <p className="mt-(--space-1) text-(length:--font-size-caption) text-muted-foreground">
          {notice.class ? className(notice.class) : t("announcements.wholeSchool")}
          {" · "}
          {notice.author ? name(notice.author) : t("announcements.fromAdmin")}
          {" · "}
          {date(notice.date)}
        </p>
        {notice.decision_note && (
          <p>
            <span className="font-medium">{t("requests.adminNote")}</span> {notice.decision_note}
          </p>
        )}
      </div>
      {(showStatus || children) && (
        <div className="flex flex-wrap items-center gap-(--space-2)">
          {showStatus && <Status value={notice.status} />}
          {children}
        </div>
      )}
    </Row>
  );
}
