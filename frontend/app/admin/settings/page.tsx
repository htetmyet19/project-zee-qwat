"use client";

// Admin > Settings: the school's profile (names, address, phone, email) and
// its school-wide rules (attendance mode, school week), one card each. Each
// card has its own form and Save, and PATCHes only its own fields.

import { Settings, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useSchoolSettings } from "@/services/school-settings";

import { ProfileCard } from "./ProfileCard";
import { RulesCard } from "./RulesCard";

export default function SchoolSettingsPage() {
  const t = useTranslations("admin.schoolSettings");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const settings = useSchoolSettings();
  const errorStatus = settings.error instanceof ApiError ? settings.error.status : null;

  let content;
  if (settings.data) {
    content = (
      <div className="flex max-w-3xl min-w-0 flex-col gap-(--space-6)">
        <ProfileCard settings={settings.data} />
        <RulesCard settings={settings.data} />
      </div>
    );
  } else if (settings.isPending || errorStatus === 401) {
    // Signed out: app/providers.tsx is already redirecting to /login.
    content = <Loading />;
  } else {
    const forbidden = errorStatus === 403;
    content = (
      <section className="max-w-3xl rounded-(--card-radius) border bg-card">
        <EmptyState
          icon={forbidden ? ShieldAlert : Settings}
          title={forbidden ? t("forbidden.title") : t("loadError.title")}
          description={forbidden ? t("forbidden.description") : t("loadError.description")}
          role="alert"
          action={
            forbidden ? undefined : (
              <Button variant="outline" onClick={() => settings.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            )
          }
        />
      </section>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      <div className="min-w-0">
        <h1 className="text-(length:--font-size-page) font-semibold">{tNav("settings")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
      </div>
      {content}
    </div>
  );
}
