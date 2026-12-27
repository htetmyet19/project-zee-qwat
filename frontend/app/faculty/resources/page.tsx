"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { Resource } from "@/app/faculty/_lib/types";

import { classSubjectValue, splitClassSubject, useClassSubjectField } from "../_components/ClassSubject";
import { ConfirmDialog, FormDialog } from "../_components/dialogs";
import { FacultyForm, type FieldSpec } from "../_components/FacultyForm";
import {
  Card,
  Choice,
  EmptyState,
  ErrorMessage,
  FileLink,
  PageHeader,
  QueryState,
  Row,
  Rows,
  Status,
  Written,
} from "../_components/ui";

interface Resources {
  approved_hosts: string[];
  resources: Resource[];
}

export default function ResourcesPage() {
  const { t } = useFacultyFormat();
  const query = useFacultyQuery<Resources>("resources/");
  const [view, setView] = useState<"current" | "archived">("current");
  return (
    <>
      <PageHeader
        title={t("resources.title")}
        action={
          query.data && (
            <FormDialog trigger={t("resources.new")} title={t("resources.new")} variant="default">
              {(close) => <ResourceForm hosts={query.data.approved_hosts} onDone={close} />}
            </FormDialog>
          )
        }
      />
      <div className="flex flex-col gap-(--space-6)">
        <Choice
          label={t("resources.view")}
          value={view}
          onChange={setView}
          options={[
            { value: "current", label: t("resources.current") },
            { value: "archived", label: t("status.archived") },
          ]}
        />
        <Card>
          <QueryState query={query}>
            {({ resources, approved_hosts }) => {
              const shown = resources.filter((item) => (item.status === "archived") === (view === "archived"));
              return shown.length === 0 ? (
                <EmptyState title={t(view === "archived" ? "resources.noArchived" : "resources.none")} />
              ) : (
                <Rows>
                  {shown.map((item) => (
                    <ResourceRow key={item.id} item={item} hosts={approved_hosts} />
                  ))}
                </Rows>
              );
            }}
          </QueryState>
        </Card>
      </div>
    </>
  );
}

function ResourceRow({ item, hosts }: { item: Resource; hosts: string[] }) {
  const { t, className, name, date } = useFacultyFormat();
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const archive = useSend();
  return (
    <Row className="items-start">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-semibold">{item.title}</h2>
        <p className="text-muted-foreground">
          {t(`resources.kinds.${item.kind}`)} ·{" "}
          {t("format.classSubject", { class: className(item.class), subject: name(item.subject.name) })} ·{" "}
          {date(item.updated_at)}
        </p>
        {item.body && <Written>{item.body}</Written>}
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium break-all text-primary underline-offset-4 hover:underline md:min-h-0"
          >
            {item.url}
          </a>
        )}
        {item.file && <FileLink file={item.file} />}
        {archive.isError && <ErrorMessage error={archive.error} />}
      </div>
      <div className="flex flex-wrap items-center gap-(--space-2)">
        <Status value={item.status} />
        {item.status !== "archived" && (
          <>
            <FormDialog trigger={t("actions.edit")} title={t("resources.edit")}>
              {(close) => <ResourceForm item={item} hosts={hosts} onDone={close} />}
            </FormDialog>
            <Button
              ref={opener}
              variant="ghost"
              onClick={() => setConfirming(true)}
              className="h-11 md:h-(--button-height)"
            >
              {t("resources.archive")}
            </Button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        title={t("resources.archiveTitle")}
        description={t("resources.archiveText")}
        confirm={t("resources.archive")}
        pending={archive.isPending}
        onConfirm={() =>
          archive.mutate({ method: "DELETE", path: `resources/${item.id}/` }, { onSettled: () => setConfirming(false) })
        }
        onClose={() => setConfirming(false)}
        returnFocusTo={opener}
      />
    </Row>
  );
}

function ResourceForm({ item, hosts, onDone }: { item?: Resource; hosts: string[]; onDone: () => void }) {
  const { t } = useFacultyFormat();
  const { field } = useClassSubjectField();
  const save = useSend();
  const extra: Record<string, FieldSpec[]> = {
    note: [{ name: "body", label: t("resources.note"), type: "textarea", maxLength: 10000 }],
    worksheet: [{ name: "file_id", label: t("resources.file"), type: "file", current: item?.file }],
    link: [
      {
        name: "url",
        label: t("resources.link"),
        maxLength: 500,
        hint: t("resources.linkHint", { hosts: hosts.join(", ") }),
      },
    ],
  };
  return (
    <FacultyForm
      fields={(values) => [
        field,
        {
          name: "kind",
          label: t("resources.kind"),
          type: "select",
          options: Object.keys(extra).map((value) => ({ value, label: t(`resources.kinds.${value}`) })),
        },
        { name: "title", label: t("resources.titleField") },
        ...(extra[values.kind] ?? []),
      ]}
      defaults={{
        class_subject: item ? classSubjectValue(item) : "",
        kind: item?.kind ?? "",
        title: item?.title ?? "",
        body: item?.body ?? "",
        url: item?.url ?? "",
      }}
      submitLabel={t("actions.publish")}
      second={item?.status === "published" ? undefined : { label: t("actions.saveDraft"), action: "draft" }}
      onSubmit={(payload, action) =>
        save.mutateAsync({
          method: item ? "PUT" : "POST",
          path: item ? `resources/${item.id}/` : "resources/",
          body: { ...splitClassSubject(payload), status: action === "draft" ? "draft" : "published" },
        })
      }
      onDone={onDone}
    />
  );
}
