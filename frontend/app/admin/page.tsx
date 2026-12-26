"use client";

import { useTranslations } from "next-intl";

import { useMe } from "@/services/auth";

// Stat cards are added in Task 16.
export default function AdminDashboardPage() {
  const t = useTranslations("admin.dashboard");
  const { data: me } = useMe();

  return (
    <div>
      {/* Reserve both lines while /api/auth/me/ loads so the page doesn't jump. */}
      <h1 className="min-h-[1.5em] text-(length:--font-size-page) font-semibold">
        {me ? t("welcome", { name: me.full_name }) : null}
      </h1>
      <p className="mt-(--space-1) min-h-[1.5em] text-muted-foreground">{me?.school?.name}</p>
    </div>
  );
}
