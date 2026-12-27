"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { Profile } from "@/app/faculty/_lib/types";

import { RequestDialog, RequestHistory } from "../_components/dialogs";
import { Card, PageHeader, QueryState } from "../_components/ui";

export default function ProfilePage() {
  const { t, name, number } = useFacultyFormat();
  const query = useFacultyQuery<Profile>("profile/");
  return (
    <>
      <PageHeader title={t("profile.title")} />
      <div className="flex flex-col gap-(--space-6)">
        <QueryState query={query}>
          {(profile) => (
            <Card
              title={name(profile.name)}
              action={
                <RequestDialog
                  kind="contact_correction"
                  fields={[{ name: "phone", label: t("profile.newPhone"), maxLength: 30 }]}
                  trigger={t("profile.request")}
                  title={t("profile.request")}
                  description={t("profile.requestHint")}
                />
              }
            >
              <dl className="grid gap-(--space-4) sm:grid-cols-3">
                {[
                  [t("profile.school"), profile.school],
                  [t("profile.phone"), number(profile.phone)],
                  [t("profile.email"), profile.email],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium wrap-anywhere">{value || t("profile.missing")}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
        </QueryState>
        <RequestHistory
          kind="contact_correction"
          title={t("profile.requests")}
          describe={(item) => (
            <p className="font-medium">
              {t("profile.phone")}: {number(item.payload.phone ?? "")}
            </p>
          )}
        />
      </div>
    </>
  );
}
