"use client";

import { useTranslations } from "next-intl";

import { useChangeLocale } from "@/hooks/use-change-locale";
import { LANGUAGES } from "@/lib/locale";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery, useSend } from "@/app/faculty/_lib/api";
import type { FacultySettings } from "@/app/faculty/_lib/types";

import {
  Card,
  Choice,
  Disclosure,
  ErrorMessage,
  Message,
  PageHeader,
  QueryState,
  ToneBadge,
} from "../_components/ui";

export default function SettingsPage() {
  const { t } = useFacultyFormat();
  const soon = useTranslations("comingSoon");
  const query = useFacultyQuery<FacultySettings>("settings/");
  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="flex max-w-3xl flex-col gap-(--space-6)">
        <QueryState query={query}>{(settings) => <Preferences settings={settings} />}</QueryState>
        <Card
          title={t("settings.account")}
          action={<ToneBadge tone="neutral">{soon("badge")}</ToneBadge>}
        >
          <p className="text-muted-foreground">{t("settings.accountSoon")}</p>
        </Card>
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
  const language = useTranslations("language");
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
          onChange={changeLocale}
          options={LANGUAGES.map((item) => ({ value: item.locale, label: language(item.label) }))}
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
