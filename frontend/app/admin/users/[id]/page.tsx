"use client";

// Admin > Users > one user: edit their details, deactivate / activate them,
// reset their password, and see their sign-in attempts.

import { ArrowLeft, ShieldAlert, UserRound, UserX } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api";
import { useSchoolUser } from "@/services/admin-users";
import { useMe } from "@/services/auth";

import { AccountActions } from "./AccountActions";
import { LoginHistoryTab } from "./LoginHistoryTab";
import { UserDetailsForm } from "./UserDetailsForm";

/** The user id from the URL, or 0 (never a real id) if it isn't a positive whole number. */
function parseUserId(segment: string | string[] | undefined): number {
  if (typeof segment !== "string" || !/^\d{1,15}$/.test(segment)) {
    return 0;
  }
  return Number(segment);
}

export default function UserDetailPage() {
  const t = useTranslations("admin.users");
  const tCommon = useTranslations("common");
  const tRoles = useTranslations("roles");
  const params = useParams<{ id: string }>();
  const id = parseUserId(params.id);
  const user = useSchoolUser(id);
  const me = useMe();
  const errorStatus = user.error instanceof ApiError ? user.error.status : null;

  const back = (
    <Link
      href="/admin/users"
      className="inline-flex w-fit items-center gap-(--space-1) text-muted-foreground hover:text-foreground hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {t("detail.back")}
    </Link>
  );

  function stateCard(content: ReactNode) {
    return (
      <div className="flex flex-col gap-(--space-6)">
        {back}
        <section className="rounded-(--card-radius) border bg-card">{content}</section>
      </div>
    );
  }

  if (id === 0 || errorStatus === 404) {
    return stateCard(
      <EmptyState icon={UserX} title={t("detail.notFound.title")} description={t("detail.notFound.description")} />,
    );
  }

  // Signed out: app/providers.tsx is already redirecting to /login.
  if (errorStatus === 401 || user.isPending) {
    return <Loading />;
  }

  if (errorStatus === 403) {
    return stateCard(
      <EmptyState
        icon={ShieldAlert}
        title={t("forbidden.title")}
        description={t("forbidden.description")}
        role="alert"
      />,
    );
  }

  if (user.isError) {
    return stateCard(
      <EmptyState
        icon={UserRound}
        title={t("detail.loadError.title")}
        description={t("detail.loadError.description")}
        role="alert"
        action={
          <Button variant="outline" onClick={() => user.refetch()} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        }
      />,
    );
  }

  const data = user.data;
  // Until we know who is signed in, treat the page as their own account: the
  // self-protection rules (no Deactivate, Role locked) are the safe default.
  const isSelf = !me.data || me.data.id === data.id;

  return (
    <div className="flex flex-col gap-(--space-6)">
      {back}

      <header className="flex flex-col gap-(--space-4) md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-(--space-3) gap-y-(--space-1)">
            <h1 className="min-w-0 text-(length:--font-size-page) font-semibold wrap-break-word">{data.full_name}</h1>
            <StatusBadge status={data.status} />
          </div>
          <p className="mt-(--space-1) text-muted-foreground wrap-break-word">
            {tRoles(data.role)}
            <span aria-hidden className="px-(--space-2)">
              ·
            </span>
            {data.email}
          </p>
        </div>
        <AccountActions user={data} isSelf={isSelf} />
      </header>

      <Tabs defaultValue="details" className="gap-(--space-4)">
        <TabsList className="w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto sm:w-fit">
          <TabsTrigger value="details" className="min-h-9 flex-none px-(--space-3)">
            {t("detail.tabs.details")}
          </TabsTrigger>
          <TabsTrigger value="history" className="min-h-9 flex-none px-(--space-3)">
            {t("detail.tabs.loginHistory")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="text-(length:--font-size-body)">
          <section className="rounded-(--card-radius) border bg-card p-(--card-padding)">
            {/* Remount on another user so the form starts from their values. */}
            <UserDetailsForm key={data.id} user={data} roleLocked={isSelf} />
          </section>
        </TabsContent>
        <TabsContent value="history" className="text-(length:--font-size-body)">
          <LoginHistoryTab userId={data.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
