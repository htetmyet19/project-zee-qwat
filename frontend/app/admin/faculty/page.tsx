"use client";

// Admin > Faculty: one record per staff member (teaching or not, with an
// optional linked login) on the Staff tab, and the daily staff attendance
// sheet, closed month by month, on the Attendance tab. The tab and each tab's
// filters live in the URL (?tab=attendance&view=month), read by
// `readStaffPageFilters`. The shell fetches nothing: each tab shows its own
// loading, no-access and error states.

import { useTranslations } from "next-intl";
import { Suspense } from "react";

import { Loading } from "@/components/Loading";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { readStaffPageFilters } from "@/lib/staff-helpers";

import { AttendanceTab } from "./AttendanceTab";
import { StaffTab } from "./StaffTab";
import { UnsavedGuardProvider, useUnsavedGuard } from "./unsaved-guard";

const TABS = ["staff", "attendance"] as const;

export default function FacultyPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <UnsavedGuardProvider>
        <FacultyPageContent />
      </UnsavedGuardProvider>
    </Suspense>
  );
}

function FacultyPageContent() {
  const t = useTranslations("admin.staff");
  const { filters, setFilters } = useUrlFilters(readStaffPageFilters);
  const { confirmLeave } = useUnsavedGuard();
  const tab = filters.tab || "staff";

  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      <div className="min-w-0">
        <h1 className="text-(length:--font-size-page) font-semibold">{t("title")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
      </div>

      <Tabs
        value={tab}
        // Leaving the Attendance tab drops the Day view's staged marks, so ask first.
        onValueChange={(value) => confirmLeave(() => setFilters({ tab: value === "attendance" ? "attendance" : "" }))}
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

        <TabsContent value="staff" className="min-w-0 text-(length:--font-size-body)">
          <StaffTab />
        </TabsContent>
        <TabsContent value="attendance" className="min-w-0 text-(length:--font-size-body)">
          <AttendanceTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
