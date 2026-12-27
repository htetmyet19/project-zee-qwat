"use client";

import Link from "next/link";
import { Suspense, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUrlValues } from "@/app/faculty/_lib/hooks/use-url-values";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { EventItem, NoticeItem, Notices, NotificationItem } from "@/app/faculty/_lib/types";

import { useClassSubjectField } from "../_components/ClassSubject";
import { ConfirmDialog, FormDialog } from "../_components/dialogs";
import { FacultyForm } from "../_components/FacultyForm";
import { NoticeRow } from "../_components/NoticeRow";
import {
  Card,
  Choice,
  EmptyState,
  ErrorMessage,
  Loading,
  PageHeader,
  QueryState,
  Row,
  Rows,
  ToneBadge,
} from "../_components/ui";

const TABS = ["notices", "mine", "events", "history"] as const;
type Tab = (typeof TABS)[number];

export default function AnnouncementsPage() {
  // Reading the address needs a Suspense boundary.
  return (
    <Suspense fallback={<Loading />}>
      <Announcements />
    </Suspense>
  );
}

function Announcements() {
  const { t } = useFacultyFormat();
  const [url, setUrl] = useUrlValues();
  const tab = TABS.find((value) => value === url("tab")) ?? "notices";
  const setTab = (value: Tab) => setUrl({ tab: value });
  const notices = useFacultyQuery<Notices>("notices/");
  const tabs = TABS.filter((value) => value !== "mine" || notices.data?.can_draft || tab === "mine");
  return (
    <>
      <PageHeader
        title={t("announcements.title")}
        action={
          notices.data?.can_draft && (
            <FormDialog
              trigger={t("announcements.new")}
              title={t("announcements.new")}
              description={t(notices.data.needs_approval ? "announcements.approvalHint" : "announcements.draftHint")}
              variant="default"
            >
              {(close) => (
                <NoticeForm
                  onDone={() => {
                    setTab("mine");
                    close();
                  }}
                />
              )}
            </FormDialog>
          )
        }
      />
      <div className="flex flex-col gap-(--space-6)">
        <Choice
          label={t("announcements.view")}
          value={tab}
          onChange={setTab}
          options={tabs.map((value) => ({ value, label: t(`announcements.tabs.${value}`) }))}
        />
        {tab === "events" ? (
          <Events />
        ) : tab === "history" ? (
          <History />
        ) : (
          <Card>
            <QueryState query={notices}>
              {(data) => {
                const items = tab === "mine" ? data.mine : data.published;
                return items.length === 0 ? (
                  <EmptyState title={t(tab === "mine" ? "announcements.noneMine" : "announcements.none")} />
                ) : (
                  <Rows>
                    {items.map((notice) =>
                      tab === "mine" ? (
                        <MyNotice key={notice.id} notice={notice} needsApproval={data.needs_approval} />
                      ) : (
                        <NoticeRow key={notice.id} notice={notice} />
                      ),
                    )}
                  </Rows>
                );
              }}
            </QueryState>
          </Card>
        )}
      </div>
    </>
  );
}

function NoticeForm({ notice, onDone }: { notice?: NoticeItem; onDone: () => void }) {
  const { t } = useFacultyFormat();
  const { classField } = useClassSubjectField();
  const save = useSend();
  return (
    <FacultyForm
      fields={[
        classField,
        { name: "title", label: t("announcements.titleField") },
        { name: "body", label: t("announcements.body"), type: "textarea", maxLength: 4000 },
      ]}
      defaults={{ class_id: notice?.class?.id ?? "", title: notice?.title.en ?? "", body: notice?.body.en ?? "" }}
      submitLabel={t("actions.saveDraft")}
      onSubmit={(body) =>
        save.mutateAsync({ method: notice ? "PUT" : "POST", path: notice ? `notices/${notice.id}/` : "notices/", body })
      }
      onDone={onDone}
    />
  );
}

function MyNotice({ notice, needsApproval }: { notice: NoticeItem; needsApproval: boolean }) {
  const { t, className } = useFacultyFormat();
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const submit = useSend();
  const label = t(needsApproval ? "announcements.submit" : "actions.publish");
  return (
    <NoticeRow notice={notice} showStatus>
      {(notice.status === "draft" || notice.status === "rejected") && (
        <>
          <FormDialog trigger={t("actions.edit")} title={t("announcements.edit")}>
            {(close) => <NoticeForm notice={notice} onDone={close} />}
          </FormDialog>
          <Button
            ref={opener}
            onClick={() => setConfirming(true)}
            className="h-11 px-(--space-4) md:h-(--button-height)"
          >
            {label}
          </Button>
          <ConfirmDialog
            open={confirming}
            title={label}
            description={t(needsApproval ? "announcements.submitText" : "announcements.publishText", {
              class: notice.class ? className(notice.class) : "",
            })}
            confirm={label}
            pending={submit.isPending}
            onConfirm={() =>
              submit.mutate(
                { method: "POST", path: `notices/${notice.id}/submit/` },
                { onSettled: () => setConfirming(false) },
              )
            }
            onClose={() => setConfirming(false)}
            returnFocusTo={opener}
          />
        </>
      )}
      {submit.isError && <ErrorMessage error={submit.error} />}
    </NoticeRow>
  );
}

function Events() {
  const { t, name, range } = useFacultyFormat();
  const query = useFacultyQuery<EventItem[]>("events/");
  return (
    <Card>
      <QueryState query={query}>
        {(events) =>
          events.length === 0 ? (
            <EmptyState title={t("announcements.noEvents")} />
          ) : (
            <Rows>
              {events.map((event) => (
                <Row key={event.id}>
                  <div className="min-w-0">
                    <h2 className="font-semibold">{name(event.title)}</h2>
                    <p className="text-muted-foreground">
                      {[range(event.starts_on, event.ends_on), name(event.place)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {event.duties.map((duty) => (
                    <ToneBadge key={duty.en} tone="warning">
                      {t("announcements.duty", { duty: name(duty) })}
                    </ToneBadge>
                  ))}
                </Row>
              ))}
            </Rows>
          )
        }
      </QueryState>
    </Card>
  );
}

function History() {
  const { t, dateTime } = useFacultyFormat();
  const query = useFacultyQuery<NotificationItem[]>("notifications/");
  const read = useSend();
  const text = (item: NotificationItem) =>
    t(`notifications.${item.code}`, { kind: item.params.kind ? t(`requests.kinds.${item.params.kind}`) : "" });
  return (
    <Card
      title={t("announcements.tabs.history")}
      action={
        query.data?.some((item) => !item.read) && (
          <Button
            variant="outline"
            disabled={read.isPending}
            onClick={() => read.mutate({ method: "POST", path: "notifications/" })}
            className="h-11 px-(--space-4) md:h-(--button-height)"
          >
            {t("announcements.markRead")}
          </Button>
        )
      }
    >
      {read.isError && <ErrorMessage error={read.error} />}
      <QueryState query={query}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title={t("announcements.noHistory")} />
          ) : (
            <Rows>
              {items.map((item) => (
                <Row key={item.id}>
                  <div className="min-w-0">
                    {item.link ? (
                      <Link
                        href={item.link}
                        className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0"
                      >
                        {text(item)}
                      </Link>
                    ) : (
                      <p className="font-medium">{text(item)}</p>
                    )}
                    <p className="text-(length:--font-size-caption) text-muted-foreground">
                      {dateTime(item.created_at)}
                    </p>
                  </div>
                  {!item.read && <ToneBadge tone="info">{t("announcements.unread")}</ToneBadge>}
                </Row>
              ))}
            </Rows>
          )
        }
      </QueryState>
    </Card>
  );
}
