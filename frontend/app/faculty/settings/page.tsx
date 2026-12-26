"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useChangeLocale } from "@/hooks/use-change-locale";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { FacultySettings, SignIn } from "@/app/faculty/_lib/types";

import { ConfirmDialog } from "../_components/dialogs";
import { FacultyForm } from "../_components/FacultyForm";
import {
  Card,
  Choice,
  Disclosure,
  EmptyState,
  ErrorMessage,
  Message,
  PageHeader,
  QueryState,
  Row,
  Rows,
  StatusBadge,
} from "../_components/ui";

export default function SettingsPage() {
  const { t } = useFacultyFormat();
  const query = useFacultyQuery<FacultySettings>("settings/");
  const change = useSend();
  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="flex max-w-3xl flex-col gap-(--space-6)">
        <QueryState query={query}>{(settings) => <Preferences settings={settings} />}</QueryState>
        <Card title={t("settings.password")}>
          <FacultyForm
            fields={[
              {
                name: "current_password",
                label: t("settings.currentPassword"),
                type: "password",
                autoComplete: "current-password",
              },
              {
                name: "new_password",
                label: t("settings.newPassword"),
                type: "password",
                autoComplete: "new-password",
                hint: t("settings.passwordHint"),
              },
            ]}
            defaults={{ current_password: "", new_password: "" }}
            submitLabel={t("settings.changePassword")}
            successText={t("settings.passwordChanged")}
            onSubmit={(body) => change.mutateAsync({ method: "POST", path: "settings/password/", body })}
          />
        </Card>
        <SignIns />
        <Card>
          <Disclosure label={t("settings.privacy")}>
            <ul className="flex max-w-prose list-disc flex-col gap-(--space-2) pl-(--space-6)">
              {["students", "sharing", "device", "audit"].map((key) => (
                <li key={key}>{t(`settings.privacyRules.${key}`)}</li>
              ))}
            </ul>
          </Disclosure>
        </Card>
      </div>
    </>
  );
}

function Preferences({ settings }: { settings: FacultySettings }) {
  const { t, locale } = useFacultyFormat();
  const save = useSend();
  const changeLocale = useChangeLocale();
  // Show the new choice while it is being saved; a failed save shows the stored one again.
  const sending = save.isPending ? (save.variables.body as Partial<FacultySettings>).notifications : undefined;
  const notifications = { ...settings.notifications, ...sending };
  return (
    <>
      <Card title={t("settings.language")}>
        <p className="mb-(--space-3) text-muted-foreground">{t("settings.languageHint")}</p>
        <Choice
          label={t("settings.language")}
          value={locale as "en" | "my"}
          onChange={(preferred_language) =>
            save.mutate(
              { method: "PATCH", path: "settings/", body: { preferred_language } },
              { onSuccess: () => changeLocale(preferred_language) },
            )
          }
          options={[
            { value: "en", label: "English" },
            { value: "my", label: "မြန်မာ" },
          ]}
        />
      </Card>
      <Card title={t("settings.notifications")}>
        {(["decisions", "notices", "messages"] as const).map((key) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-(--space-3)">
            <input
              type="checkbox"
              checked={notifications[key]}
              disabled={save.isPending}
              onChange={(event) =>
                save.mutate({
                  method: "PATCH",
                  path: "settings/",
                  body: { notifications: { [key]: event.target.checked } },
                })
              }
              className="size-5 shrink-0 accent-(--brand-primary)"
            />
            {t(`settings.notify.${key}`)}
          </label>
        ))}
        {save.isError && <ErrorMessage error={save.error} />}
        {save.isSuccess && <Message tone="success">{t("settings.saved")}</Message>}
      </Card>
    </>
  );
}

function SignIns() {
  const { t, dateTime, number } = useFacultyFormat();
  const query = useFacultyQuery<SignIn[]>("settings/sessions/");
  const end = useSend<{ ended: number }>();
  const [confirming, setConfirming] = useState(false);
  return (
    <Card>
      <Disclosure label={t("settings.signIns")}>
        <QueryState query={query}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState>{t("settings.noSignIns")}</EmptyState>
            ) : (
              <Rows>
                {items.map((item) => (
                  <Row key={item.id}>
                    <span>
                      <span className="font-medium">{item.device || t("settings.unknownDevice")}</span>
                      <span className="block text-muted-foreground">{dateTime(item.created_at)}</span>
                    </span>
                    <StatusBadge tone={item.success ? "success" : "error"}>
                      {t(item.success ? "settings.signedIn" : "settings.signInFailed")}
                    </StatusBadge>
                  </Row>
                ))}
              </Rows>
            )
          }
        </QueryState>
        <div className="mt-(--space-4) flex flex-col gap-(--space-3)">
          {end.isError && <ErrorMessage error={end.error} />}
          {end.isSuccess && <Message tone="success">{t("settings.ended", { count: number(end.data.ended) })}</Message>}
          <div className="flex flex-wrap gap-(--space-3)">
            <Button
              variant="outline"
              onClick={() => setConfirming(true)}
              className="h-11 px-(--space-4) md:h-(--button-height)"
            >
              {t("settings.endOthers")}
            </Button>
          </div>
        </div>
      </Disclosure>
      <ConfirmDialog
        open={confirming}
        title={t("settings.endOthers")}
        description={t("settings.endOthersText")}
        confirm={t("settings.endOthers")}
        pending={end.isPending}
        onConfirm={() =>
          end.mutate({ method: "DELETE", path: "settings/sessions/" }, { onSettled: () => setConfirming(false) })
        }
        onClose={() => setConfirming(false)}
      />
    </Card>
  );
}
