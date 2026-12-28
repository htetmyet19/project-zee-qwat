"use client";

// Admin dashboard: the school's active student, teacher and staff counts and
// the Finance approvals waiting, then the welcome.

import { BriefcaseBusiness, ChartColumn, GraduationCap, Presentation, ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { EmptyState } from "@/components/EmptyState";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { localName } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { useDashboardSummary } from "@/services/admin-users";
import { useMe } from "@/services/auth";

import { FinanceApprovalsCard } from "./FinanceApprovalsCard";

export default function AdminDashboardPage() {
  const t = useTranslations("admin.dashboard");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { data: me } = useMe();
  const summary = useDashboardSummary();
  const errorStatus = summary.error instanceof ApiError ? summary.error.status : null;

  let stats;
  if (errorStatus === 403) {
    stats = (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState icon={ShieldAlert} title={t("forbidden.title")} description={t("forbidden.description")} role="alert" />
      </section>
    );
  } else if (summary.isError && !summary.data && errorStatus !== 401) {
    // Only when there's nothing to show: a failed background refresh keeps the
    // last counts. (Signed out: app/providers.tsx is already redirecting to /login.)
    stats = (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState
          icon={ChartColumn}
          title={t("loadError.title")}
          description={t("loadError.description")}
          role="alert"
          action={
            <Button variant="outline" onClick={() => summary.refetch()} className="px-(--space-4)">
              {tCommon("retry")}
            </Button>
          }
        />
      </section>
    );
  } else {
    // auto-fit: four across on a wide screen, one column on a phone. The
    // Finance card reads its own query, so only this normal state shows it.
    stats = (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-(--space-4)">
        <StatCard label={t("stats.students")} value={summary.data?.students} icon={GraduationCap} />
        <StatCard label={t("stats.teachers")} value={summary.data?.teachers} icon={Presentation} />
        <StatCard label={t("stats.staff")} value={summary.data?.staff} icon={BriefcaseBusiness} />
        <FinanceApprovalsCard />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-(--space-6)">
      {stats}
      <div>
        {/* Reserve both lines while /api/auth/me/ loads so the page doesn't jump. */}
        <h1 className="min-h-[1.5em] text-(length:--font-size-page) font-semibold">
          {me ? t("welcome", { name: me.full_name }) : null}
        </h1>
        <p className="mt-(--space-1) min-h-[1.5em] text-muted-foreground">
          {me?.school ? localName(me.school.name, me.school.name_my, locale) : null}
        </p>
      </div>
    </div>
  );
}
