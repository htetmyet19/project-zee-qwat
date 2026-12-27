"use client";

import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { Profile } from "@/app/faculty/_lib/types";

import { RequestDialog, RequestHistory } from "../_components/dialogs";
import { Card, PageHeader, QueryState, Status } from "../_components/ui";

export default function ProfilePage() {
  const { t, name, number, date } = useFacultyFormat();
  const query = useFacultyQuery<Profile>("profile/");
  return (
    <>
      <PageHeader title={t("profile.title")} />
      <div className="flex flex-col gap-(--space-6)">
        <QueryState query={query}>
          {(profile) => (
            <>
              <Card title={name(profile.name)} action={<Status value={profile.status} />}>
                <Details
                  items={[
                    [t("profile.staffCode"), profile.staff_code],
                    [t("profile.school"), profile.school],
                    [
                      t("profile.joined"),
                      t("format.year", { date: date(profile.joined_on), year: number(profile.joined_on.slice(0, 4)) }),
                    ],
                  ]}
                />
              </Card>
              <Card
                title={t("profile.contact")}
                action={
                  <RequestDialog
                    kind="contact_correction"
                    fields={[
                      { name: "phone", label: t("profile.phone"), required: false, maxLength: 30 },
                      { name: "address", label: t("profile.address"), required: false, maxLength: 200 },
                    ]}
                    trigger={t("profile.request")}
                    title={t("profile.request")}
                    description={t("profile.requestHint")}
                  />
                }
              >
                <Details
                  items={[
                    [t("profile.phone"), number(profile.phone)],
                    [t("profile.email"), profile.email],
                    [t("profile.address"), profile.address],
                  ]}
                />
              </Card>
            </>
          )}
        </QueryState>
        <RequestHistory
          kind="contact_correction"
          title={t("profile.requests")}
          describe={(item) => (
            <p className="font-medium">
              {Object.entries(item.payload)
                .map(([key, value]) => `${t(`profile.${key}`)}: ${value}`)
                .join(" · ")}
            </p>
          )}
        />
      </div>
    </>
  );
}

function Details({ items }: { items: [string, string][] }) {
  const { t } = useFacultyFormat();
  return (
    <dl className="grid gap-(--space-4) sm:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium wrap-anywhere">{value || t("profile.missing")}</dd>
        </div>
      ))}
    </dl>
  );
}
