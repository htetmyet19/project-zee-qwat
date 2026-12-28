"use client";

import { useTranslations } from "next-intl";

import { useChangeLocale } from "@/hooks/use-change-locale";
import { LANGUAGES } from "@/lib/locale";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";

import { Card, Choice, Disclosure, PageHeader, ToneBadge } from "../_components/ui";

export default function SettingsPage() {
  const { t, locale } = useFacultyFormat();
  const soon = useTranslations("comingSoon");
  const language = useTranslations("language");
  const changeLocale = useChangeLocale();
  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="flex max-w-3xl flex-col gap-(--space-6)">
        <Card title={t("settings.language")}>
          <p className="mb-(--space-3) text-muted-foreground">{t("settings.languageHint")}</p>
          <Choice
            label={t("settings.language")}
            value={locale as "en" | "my"}
            onChange={changeLocale}
            options={LANGUAGES.map((item) => ({ value: item.locale, label: language(item.label) }))}
          />
        </Card>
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
