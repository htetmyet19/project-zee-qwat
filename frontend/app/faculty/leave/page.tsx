"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { RequestItem } from "@/app/faculty/_lib/types";

import { RequestDialog, RequestRow } from "../_components/dialogs";
import { Card, EmptyState, PageHeader, QueryState, Rows } from "../_components/ui";

const LEAVE_TYPES = ["casual", "medical", "earned", "other"];

export default function LeaveRequestsPage() {
  const { t, range } = useFacultyFormat();
  const query = useFacultyQuery<RequestItem[]>("requests/?kind=leave");
  return (
    <>
      <PageHeader
        title={t("leave.title")}
        hint={t("leave.hint")}
        action={
          <RequestDialog
            kind="leave"
            fields={[
              {
                name: "leave_type",
                label: t("leave.type"),
                type: "select",
                options: LEAVE_TYPES.map((value) => ({ value, label: t(`leave.types.${value}`) })),
              },
              { name: "starts_on", label: t("leave.from"), type: "date" },
              { name: "ends_on", label: t("leave.to"), type: "date" },
              { name: "file_id", label: t("leave.document"), type: "file", required: false },
            ]}
            trigger={t("leave.request")}
            title={t("leave.request")}
            variant="default"
          />
        }
      />
      <Card title={t("leave.requests")}>
        <QueryState query={query}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState title={t("requests.none")} />
            ) : (
              <Rows>
                {items.map((item) => (
                  <RequestRow key={item.id} item={item}>
                    <p className="font-semibold">
                      {t(`leave.types.${item.payload.leave_type}`)} ·{" "}
                      {range(item.payload.starts_on ?? "", item.payload.ends_on ?? "")}
                    </p>
                  </RequestRow>
                ))}
              </Rows>
            )
          }
        </QueryState>
      </Card>
    </>
  );
}
