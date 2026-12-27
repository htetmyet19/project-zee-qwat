"use client";

// Admin > Academics: academic years (and their terms), grades and sections,
// subjects and curriculum, and teacher allocation, one tab each. The tab and
// the selected year live in the URL (?tab=classes&year=3), so a reload or a
// shared link opens the same view. Tabs 2–4 work on one year, chosen above
// their content (default: the current year).

import { CalendarDays, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, Suspense } from "react";

import { SetupEmptyState } from "@/components/academics/SetupEmptyState";
import { YearSelect } from "@/components/academics/YearSelect";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { defaultYearId } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { useAcademicYears } from "@/services/academics";
import type { AcademicYear } from "@/types/api";

import { ClassesTab } from "./ClassesTab";
import { YearsTab } from "./YearsTab";

const TABS = ["years", "classes", "subjects", "allocation"] as const;
type Tab = (typeof TABS)[number];

function isTab(value: string): value is Tab {
  return (TABS as readonly string[]).includes(value);
}

// The default tab ("years") and no chosen year stay out of the URL. This page
// has no pages, so `page` is always 1 and never written.
type Filters = { tab: string; year: string; page: number };

function readFilters(params: URLSearchParams): Filters {
  const tab = params.get("tab") ?? "";
  const year = params.get("year") ?? "";
  return { tab: isTab(tab) ? tab : "", year: /^[1-9]\d*$/.test(year) ? year : "", page: 1 };
}

export default function AcademicsPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <AcademicsPageContent />
    </Suspense>
  );
}

function AcademicsPageContent() {
  const t = useTranslations("admin.academics");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const tComingSoon = useTranslations("comingSoon");
  const { filters, setFilters } = useUrlFilters(readFilters);
  const tab: Tab = isTab(filters.tab) ? filters.tab : "years";

  const years = useAcademicYears();
  const yearList = years.data?.results ?? [];
  // A year from the URL that isn't one of the school's (deleted, or an old link) falls back to the default.
  const urlYear = Number(filters.year);
  const selectedYear: AcademicYear | undefined =
    yearList.find((year) => year.id === urlYear) ?? yearList.find((year) => year.id === defaultYearId(yearList));

  const errorStatus = years.error instanceof ApiError ? years.error.status : null;

  const header = (
    <div className="min-w-0">
      <h1 className="text-(length:--font-size-page) font-semibold">{tNav("academics")}</h1>
      <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
    </div>
  );

  // Signed out: app/providers.tsx is already redirecting to /login.
  if (errorStatus === 401) {
    return <Loading />;
  }

  if (errorStatus === 403 || (years.isError && !years.data)) {
    const forbidden = errorStatus === 403;
    return (
      <div className="flex flex-col gap-(--space-6)">
        {header}
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={forbidden ? ShieldAlert : CalendarDays}
            title={forbidden ? t("forbidden.title") : t("loadError.title")}
            description={forbidden ? t("forbidden.description") : t("loadError.description")}
            role="alert"
            action={
              forbidden ? undefined : (
                <Button variant="outline" onClick={() => years.refetch()} className="px-(--space-4)">
                  {tCommon("retry")}
                </Button>
              )
            }
          />
        </section>
      </div>
    );
  }

  /** Tabs 2–4: the year picker above `content`, or the "create a year first" step. */
  function yearScoped(content: (year: AcademicYear) => ReactNode) {
    if (years.isPending) {
      return <Loading />;
    }
    if (!selectedYear) {
      return (
        <section className="rounded-(--card-radius) border bg-card">
          <SetupEmptyState step="year" />
        </section>
      );
    }
    return (
      <div className="flex flex-col gap-(--space-6)">
        <YearSelect
          years={yearList}
          value={selectedYear.id}
          onChange={(id) => setFilters({ year: String(id) })}
          label={t("yearSelect.label")}
        />
        {content(selectedYear)}
      </div>
    );
  }

  /** Until Task 9 builds them, the Subjects and Allocation tabs say they're on the way. */
  function placeholder(title: string) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState title={title} description={tComingSoon("description", { section: title })} />
      </section>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      {header}

      <Tabs
        value={tab}
        onValueChange={(value) => setFilters({ tab: value === "years" ? "" : value })}
        className="min-w-0 gap-(--space-6)"
      >
        {/* On phones the tab list scrolls sideways in its own box, not the page. */}
        <div className="-mx-(--space-1) overflow-x-auto px-(--space-1) pb-(--space-1)">
          <TabsList aria-label={t("tabs.label")} className="w-max justify-start group-data-horizontal/tabs:h-auto">
            {TABS.map((value) => (
              <TabsTrigger key={value} value={value} className="min-h-9 flex-none px-(--space-3)">
                {t(`tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="years" className="min-w-0 text-(length:--font-size-body)">
          <YearsTab years={yearList} isLoading={years.isPending} />
        </TabsContent>
        <TabsContent value="classes" className="min-w-0 text-(length:--font-size-body)">
          {yearScoped((year) => (
            <ClassesTab year={year} />
          ))}
        </TabsContent>
        <TabsContent value="subjects" className="min-w-0 text-(length:--font-size-body)">
          {yearScoped(() => placeholder(t("tabs.subjects")))}
        </TabsContent>
        <TabsContent value="allocation" className="min-w-0 text-(length:--font-size-body)">
          {yearScoped(() => placeholder(t("tabs.allocation")))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
