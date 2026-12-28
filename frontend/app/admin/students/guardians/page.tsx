"use client";

// Admin > Students > Guardians: everyone recorded as a student's parent or
// guardian, searchable by name, phone or email. A row opens the guardian's
// dialog (details, linked students, edit, login, delete). There is no create
// button: guardians are added from a student's record, so the list doesn't
// fill with guardians who have no children. Search and page live in the URL
// (?search=&page=).

import { ShieldAlert, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, Suspense, useEffect, useRef, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Pagination } from "@/components/Pagination";
import { SearchBar } from "@/components/SearchBar";
import { Button } from "@/components/ui/button";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { localName } from "@/lib/academic-helpers";
import { ApiError, DRF_PAGE_SIZE } from "@/lib/api";
import { readGuardianFilters } from "@/lib/guardian-form";
import { useGuardians } from "@/services/guardians";
import type { Guardian } from "@/types/guardians";

import { nameList } from "../GuardianLinkModal";
import { GuardianDetailModal } from "./GuardianDetailModal";

export default function GuardiansPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <GuardiansPageContent />
    </Suspense>
  );
}

function GuardiansPageContent() {
  const t = useTranslations("admin.guardians");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { filters, setFilters } = useUrlFilters(readGuardianFilters);
  const { search, page } = filters;
  // Where focus goes after a guardian is deleted (their row is gone). The
  // heading, because the shared SearchBar takes no ref.
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Bumping `key` remounts the dialog, so each opening starts fresh.
  const [detail, setDetail] = useState<{ id: number | null; open: boolean; key: number }>({
    id: null,
    open: false,
    key: 0,
  });

  const guardians = useGuardians({ search, page });

  // A page number past the end (an old link, or rows removed since) is a 404
  // from DRF: start again from page 1.
  const outOfRange = guardians.error instanceof ApiError && guardians.error.status === 404 && page > 1;
  useEffect(() => {
    if (outOfRange) {
      setFilters({ page: 1 });
    }
  }, [outOfRange, setFilters]);

  const errorStatus = guardians.error instanceof ApiError ? guardians.error.status : null;

  const header = (
    <div className="min-w-0">
      <h1 ref={headingRef} tabIndex={-1} className="text-(length:--font-size-page) font-semibold outline-none">
        {tNav("guardians")}
      </h1>
      <p className="mt-(--space-1) text-muted-foreground">{t("list.subtitle")}</p>
    </div>
  );

  // Signed out: app/providers.tsx is already redirecting to /login.
  if (errorStatus === 401) {
    return <Loading />;
  }

  if (errorStatus === 403) {
    return (
      <Page header={header}>
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={ShieldAlert}
            title={t("list.forbidden.title")}
            description={t("list.forbidden.description")}
            role="alert"
          />
        </section>
      </Page>
    );
  }

  const columns: DataTableColumn<Guardian>[] = [
    {
      key: "name",
      header: t("list.columns.name"),
      cell: (guardian) => <span className="font-medium">{localName(guardian.full_name, guardian.name_my, locale)}</span>,
    },
    {
      key: "phone",
      header: t("list.columns.phone"),
      cell: (guardian) => (
        <a
          href={`tel:${guardian.phone}`}
          // The row's own click handler would open the dialog as well.
          onClick={(event) => event.stopPropagation()}
          className="text-(--brand-primary) underline-offset-4 hover:underline"
        >
          {guardian.phone}
        </a>
      ),
      className: "whitespace-nowrap",
    },
    {
      key: "children",
      header: t("list.columns.children"),
      cell: (guardian) =>
        guardian.students.length > 0 ? (
          nameList(guardian.students, locale)
        ) : (
          <span className="text-muted-foreground">{t("linkModal.noChildren")}</span>
        ),
    },
    {
      key: "login",
      header: t("list.columns.login"),
      cell: (guardian) =>
        guardian.user ? guardian.user.email : <span className="text-muted-foreground">{t("card.noLogin")}</span>,
    },
  ];

  const loadFailed = guardians.isError && !guardians.data && !outOfRange;

  return (
    <Page header={header}>
      <SearchBar
        value={search}
        onChange={(value) => setFilters({ search: value })}
        label={t("list.searchLabel")}
        placeholder={t("linkModal.searchPlaceholder")}
        className="md:max-w-sm"
      />

      {loadFailed ? (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={Users}
            title={t("list.loadError.title")}
            description={t("list.loadError.description")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => guardians.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-(--space-4)">
          <DataTable
            columns={columns}
            rows={guardians.data?.results ?? []}
            isLoading={guardians.isPending || outOfRange}
            caption={t("list.caption")}
            onRowClick={(guardian) => setDetail((state) => ({ id: guardian.id, open: true, key: state.key + 1 }))}
            className={guardians.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}
            empty={
              search ? (
                <EmptyState icon={Users} title={t("list.emptySearch")} />
              ) : (
                <EmptyState icon={Users} title={t("list.empty.title")} description={t("list.empty.description")} />
              )
            }
          />
          {guardians.data && (
            <Pagination
              page={page}
              pageSize={DRF_PAGE_SIZE}
              total={guardians.data.count}
              onPageChange={(next) => setFilters({ page: next })}
              disabled={guardians.isPlaceholderData}
            />
          )}
        </div>
      )}

      <GuardianDetailModal
        key={`detail-${detail.key}`}
        guardianId={detail.id}
        open={detail.open}
        onOpenChange={(open) => setDetail((state) => ({ ...state, open }))}
        afterDeleteFocus={headingRef}
      />
    </Page>
  );
}

function Page({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      {header}
      {children}
    </div>
  );
}
