"use client";

// Admin > Finance: approve or reject what Finance has waiting, see where the
// money is, and read Finance's reports, one tab each. The page calls Finance's
// own API (/api/finance/...). The tab and each tab's filters live in the URL
// (?tab=reports&report=budget), read by `readFinanceFilters`.
//
// GET approvals/ gates the whole page: its 400 means the school's Finance isn't
// set up, and then no tab loads anything (dashboard/ and reports/ would answer
// 200 with empty data, so they can't tell).

import { ShieldAlert, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, Suspense } from "react";

import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { FINANCE_TABS, financeSetupState, isFinanceTab, readFinanceFilters } from "@/lib/finance-oversight";
import { useFinanceApprovals } from "@/services/finance-oversight";

import { ApprovalsTab } from "./ApprovalsTab";
import { MoneyTab } from "./MoneyTab";
import { ReportsTab } from "./ReportsTab";

export default function FinanceOversightPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <FinanceOversightContent />
    </Suspense>
  );
}

function FinanceOversightContent() {
  const t = useTranslations("admin.financeOversight");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const { filters, setFilters } = useUrlFilters(readFinanceFilters);
  const tab = filters.tab || "approvals";

  const approvals = useFinanceApprovals();
  const setup = financeSetupState(approvals);

  const header = (
    <div className="min-w-0">
      <h1 className="text-(length:--font-size-page) font-semibold">{tNav("finance")}</h1>
      <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
    </div>
  );

  if (setup === "forbidden" || setup === "error") {
    const forbidden = setup === "forbidden";
    return (
      <div className="flex flex-col gap-(--space-6)">
        {header}
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={forbidden ? ShieldAlert : Wallet}
            title={forbidden ? t("forbidden.title") : t("loadError.title")}
            description={forbidden ? t("forbidden.description") : t("loadError.description")}
            role="alert"
            action={
              forbidden ? undefined : (
                <Button variant="outline" onClick={() => approvals.refetch()} className="px-(--space-4)">
                  {tCommon("retry")}
                </Button>
              )
            }
          />
        </section>
      </div>
    );
  }

  /** A tab's content once Finance answered; a calm "not set up" or a spinner until then. */
  function gated(content: ReactNode) {
    if (setup === "ready") {
      return content;
    }
    if (setup === "not-set-up") {
      return (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={Wallet}
            title={t("notSetUp.title")}
            description={t("notSetUp.description")}
            role="status"
          />
        </section>
      );
    }
    // Loading, or signed out (app/providers.tsx is already redirecting to /login).
    return <Loading />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      {header}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (isFinanceTab(value)) setFilters({ tab: value === "approvals" ? "" : value });
        }}
        className="min-w-0 gap-(--space-6)"
      >
        {/* On phones the tab list scrolls sideways in its own box, not the page. */}
        <div className="-mx-(--space-1) overflow-x-auto px-(--space-1) pb-(--space-1)">
          <TabsList aria-label={t("tabs.label")} className="w-max justify-start group-data-horizontal/tabs:h-auto">
            {FINANCE_TABS.map((value) => (
              <TabsTrigger key={value} value={value} className="min-h-9 flex-none px-(--space-3)">
                {t(`tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="approvals" className="min-w-0 text-(length:--font-size-body)">
          {gated(<ApprovalsTab />)}
        </TabsContent>
        <TabsContent value="money" className="min-w-0 text-(length:--font-size-body)">
          {gated(<MoneyTab />)}
        </TabsContent>
        <TabsContent value="reports" className="min-w-0 text-(length:--font-size-body)">
          {gated(<ReportsTab />)}
        </TabsContent>
      </Tabs>
    </div>
  );
}
