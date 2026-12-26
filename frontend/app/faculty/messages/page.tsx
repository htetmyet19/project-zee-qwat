"use client";

import { cn } from "cn";
import { useState } from "react";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { Recipients, Thread } from "@/app/faculty/_lib/types";

import { FormDialog, RequestDialog, RequestHistory } from "../_components/dialogs";
import { FacultyForm, type FieldSpec } from "../_components/FacultyForm";
import { Card, EmptyState, Message, PageHeader, QueryState, Status, Written } from "../_components/ui";

export default function MessagesPage() {
  const { t } = useFacultyFormat();
  const threads = useFacultyQuery<Thread[]>("messages/");
  const recipients = useFacultyQuery<Recipients>("messages/recipients/");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title={t("messages.title")}
        action={
          recipients.data && (
            <FormDialog trigger={t("messages.new")} title={t("messages.new")} variant="default">
              {(close) => (
                <NewMessage
                  recipients={recipients.data}
                  onDone={(thread) => {
                    setOpen(thread);
                    close();
                  }}
                />
              )}
            </FormDialog>
          )
        }
      />
      <div className="flex flex-col gap-(--space-6)">
        <Card title={t("messages.threads")}>
          <QueryState query={threads}>
            {(items) =>
              items.length === 0 ? (
                <EmptyState>{t("messages.none")}</EmptyState>
              ) : (
                <div className="divide-y">
                  {items.map((thread) => (
                    <ThreadView
                      key={thread.id}
                      thread={thread}
                      open={open === thread.id}
                      onToggle={() => setOpen(open === thread.id ? null : thread.id)}
                    />
                  ))}
                </div>
              )
            }
          </QueryState>
        </Card>
        <Card
          title={t("messages.safeguarding")}
          action={
            <RequestDialog
              kind="safeguarding"
              fields={[{ ...useStudentField(recipients.data), required: false }]}
              trigger={t("messages.raiseConcern")}
              title={t("messages.raiseConcern")}
              description={t("messages.safeguardingPrivate")}
            />
          }
        >
          <p className="max-w-prose">{t("messages.safeguardingHint")}</p>
        </Card>
        <RequestHistory kind="safeguarding" title={t("messages.concerns")} />
      </div>
    </>
  );
}

function useStudentField(recipients: Recipients | undefined): FieldSpec {
  const { t, name, className } = useFacultyFormat();
  return {
    name: "student_id",
    label: t("format.student"),
    type: "select",
    options: (recipients?.students ?? []).map((student) => ({
      value: student.id,
      label: `${name(student.name)} · ${className(student.class)}`,
    })),
  };
}

function ThreadView({ thread, open, onToggle }: { thread: Thread; open: boolean; onToggle: () => void }) {
  const { t, name, dateTime } = useFacultyFormat();
  const reply = useSend();
  const last = thread.messages[thread.messages.length - 1];
  const who = thread.guardian
    ? t("messages.guardianOf", {
        guardian: name(thread.guardian.name),
        relation: t(`messages.relations.${thread.guardian.relation}`),
        student: thread.student ? name(thread.student.name) : "",
      })
    : thread.student
      ? name(thread.student.name)
      : t("messages.channels.admin");
  return (
    <section className="py-(--space-3)">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-h-11 w-full flex-wrap items-center justify-between gap-(--space-2) rounded-(--button-radius) text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="min-w-0">
            <span className="font-semibold text-primary">{thread.subject}</span>
            <span className="block text-muted-foreground">{who}</span>
          </span>
          {last && (
            <span className="text-(length:--font-size-caption) text-muted-foreground">{dateTime(last.created_at)}</span>
          )}
        </button>
      </h3>
      {open && (
        <div className="mt-(--space-3) flex flex-col gap-(--space-3)">
          {thread.messages.map((message) => {
            const mine = message.sender === "teacher";
            return (
              <div
                key={message.id}
                className={cn(
                  "max-w-prose rounded-(--card-radius) border p-(--space-3)",
                  mine ? "self-end bg-(--info-bg)" : "self-start bg-background",
                )}
              >
                <p className="font-medium">{mine ? t("messages.you") : t("messages.them")}</p>
                <Written>{message.body}</Written>
                <div className="mt-(--space-1) flex flex-wrap items-center gap-(--space-2) text-(length:--font-size-caption) text-muted-foreground">
                  {dateTime(message.created_at)}
                  {mine && message.status !== "sent" && <Status value={message.status} />}
                </div>
              </div>
            );
          })}
          <FacultyForm
            fields={[{ name: "body", label: t("messages.reply"), type: "textarea", maxLength: 4000 }]}
            defaults={{ body: "" }}
            submitLabel={t("actions.send")}
            onSubmit={(body) => reply.mutateAsync({ method: "POST", path: `messages/${thread.id}/replies/`, body })}
          />
        </div>
      )}
    </section>
  );
}

function NewMessage({ recipients, onDone }: { recipients: Recipients; onDone: (thread: string) => void }) {
  const { t, name } = useFacultyFormat();
  const studentField = useStudentField(recipients);
  const create = useSend<Thread>();

  const guardiansOf = (id: string) => recipients.students.find((student) => student.id === id)?.guardians ?? [];
  return (
    <FacultyForm
      fields={(values) => [
        {
          name: "channel",
          label: t("messages.to"),
          type: "select",
          options: ["guardian", "student", "admin"].map((value) => ({ value, label: t(`messages.channels.${value}`) })),
        },
        ...(values.channel === "guardian" || values.channel === "student" ? [studentField] : []),
        ...(values.channel === "guardian" && values.student_id
          ? [
              {
                name: "guardian_id",
                label: t("messages.guardian"),
                type: "select" as const,
                hint: guardiansOf(values.student_id).length === 0 ? t("messages.noGuardian") : undefined,
                options: guardiansOf(values.student_id).map((guardian) => ({
                  value: guardian.id,
                  label: `${name(guardian.name)} (${t(`messages.relations.${guardian.relation}`)})`,
                })),
              },
            ]
          : []),
        { name: "subject", label: t("messages.subject") },
        { name: "body", label: t("messages.body"), type: "textarea", maxLength: 4000 },
      ]}
      defaults={{ channel: "", student_id: "", guardian_id: "", subject: "", body: "" }}
      submitLabel={t("actions.send")}
      onSubmit={async (body) => onDone((await create.mutateAsync({ method: "POST", path: "messages/", body })).id)}
    >
      <Message tone="info">{t(recipients.needs_review ? "messages.reviewed" : "messages.direct")}</Message>
    </FacultyForm>
  );
}
