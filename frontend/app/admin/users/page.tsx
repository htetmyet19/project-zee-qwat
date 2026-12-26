"use client";

// Admin > Users: search and filter the school's users, open one, or create a
// new one. Filters and the page number live in the URL (?search=&role=&status=&page=),
// so coming back from a user's page keeps the list where it was.

import { ScrollText, ShieldAlert, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense, useEffect, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Pagination } from "@/components/Pagination";
import { SearchBar } from "@/components/SearchBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { SCHOOL_ROLES } from "@/lib/roles";
import { ADMIN_USERS_PAGE_SIZE, useSchoolUsers } from "@/services/admin-users";
import type { SchoolUser, UserStatus } from "@/types/api";

import { CreateUserModal } from "./CreateUserModal";

const USER_STATUSES = ["active", "pending", "inactive"] as const satisfies readonly UserStatus[];
const ALL = "all"; // Radix Select can't use "" as an item value.

type Filters = { search: string; role: string; status: string; page: number };

function readFilters(params: URLSearchParams): Filters {
  const role = params.get("role") ?? "";
  const status = params.get("status") ?? "";
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  return {
    search: params.get("search") ?? "",
    role: (SCHOOL_ROLES as readonly string[]).includes(role) ? role : "",
    status: (USER_STATUSES as readonly string[]).includes(status) ? status : "",
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

export default function UsersPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <UsersPageContent />
    </Suspense>
  );
}

function UsersPageContent() {
  const t = useTranslations("admin.users");
  const tCommon = useTranslations("common");
  const tRoles = useTranslations("roles");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = readFilters(new URLSearchParams(searchParams.toString()));
  const { search, role, status, page } = filters;

  const [createOpen, setCreateOpen] = useState(false);
  // Bumping createKey remounts the modal with a fresh form.
  const [createKey, setCreateKey] = useState(0);
  // SearchBar only reads its value on mount. "Clear filters" remounts it
  // empty; it can't wait for `search` to update, because Next applies URL
  // changes to useSearchParams in a transition, after this render.
  const [searchBox, setSearchBox] = useState({ key: 0, initial: search });

  const users = useSchoolUsers({ search, role, status, page });
  const filtered = Boolean(search || role || status);

  // Changing a filter goes back to page 1. replaceState updates useSearchParams
  // without a server round trip or a new history entry per keystroke. It
  // starts from window.location, which replaceState updates at once, so two
  // quick changes (a debounced search, then a role) don't overwrite each other.
  function setFilters(changes: Partial<Filters>) {
    const next = { ...readFilters(new URLSearchParams(window.location.search)), ...changes };
    if (!("page" in changes)) next.page = 1;
    const query = new URLSearchParams();
    if (next.search.trim()) query.set("search", next.search.trim());
    if (next.role) query.set("role", next.role);
    if (next.status) query.set("status", next.status);
    if (next.page > 1) query.set("page", String(next.page));
    const qs = query.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  }

  function clearFilters() {
    setSearchBox((box) => ({ key: box.key + 1, initial: "" }));
    setFilters({ search: "", role: "", status: "" });
  }

  // A page number past the end (an old link, or rows removed since) is a 404
  // from DRF: start again from page 1.
  const outOfRange = users.error instanceof ApiError && users.error.status === 404 && page > 1;
  useEffect(() => {
    if (outOfRange) {
      const query = new URLSearchParams(window.location.search);
      query.delete("page");
      const qs = query.toString();
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    }
  }, [outOfRange, pathname]);

  const errorStatus = users.error instanceof ApiError ? users.error.status : null;

  const header = (
    <div className="flex flex-col gap-(--space-4) sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-(length:--font-size-page) font-semibold">{t("title")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
      </div>
      {errorStatus !== 403 && (
        <div className="flex flex-wrap gap-(--space-2)">
          <Button variant="outline" asChild className="px-(--space-4)">
            <Link href="/admin/audit-log">
              <ScrollText aria-hidden />
              {t("auditLog")}
            </Link>
          </Button>
          <Button
            className="px-(--space-4)"
            onClick={() => {
              setCreateKey((key) => key + 1);
              setCreateOpen(true);
            }}
          >
            <UserPlus aria-hidden />
            {t("create")}
          </Button>
        </div>
      )}
    </div>
  );

  // Signed out: app/providers.tsx is already redirecting to /login.
  if (errorStatus === 401) {
    return <Loading />;
  }

  if (errorStatus === 403) {
    return (
      <div className="flex flex-col gap-(--space-6)">
        {header}
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={ShieldAlert}
            title={t("forbidden.title")}
            description={t("forbidden.description")}
            role="alert"
          />
        </section>
      </div>
    );
  }

  const columns: DataTableColumn<SchoolUser>[] = [
    {
      key: "name",
      header: t("table.name"),
      cell: (user) => (
        <Link
          href={`/admin/users/${user.id}`}
          // The row's own click handler would navigate a second time.
          onClick={(event) => event.stopPropagation()}
          className="font-medium text-foreground hover:text-(--brand-primary) hover:underline"
        >
          {user.full_name}
        </Link>
      ),
    },
    { key: "email", header: t("table.email"), cell: (user) => user.email, className: "text-muted-foreground" },
    { key: "role", header: t("table.role"), cell: (user) => tRoles(user.role) },
    { key: "status", header: t("table.status"), cell: (user) => <StatusBadge status={user.status} /> },
    {
      key: "phone",
      header: t("table.phone"),
      cell: (user) => user.phone || <span aria-hidden>—</span>,
      className: "text-muted-foreground",
    },
  ];

  const loadFailed = users.isError && !users.data && !outOfRange;

  return (
    <div className="flex flex-col gap-(--space-6)">
      {header}

      <div className="flex flex-col gap-(--space-3) md:flex-row">
        <SearchBar
          key={searchBox.key}
          value={searchBox.initial}
          onChange={(value) => setFilters({ search: value })}
          label={t("search.label")}
          placeholder={t("search.placeholder")}
          className="md:max-w-sm"
        />
        <Select value={role || ALL} onValueChange={(value) => setFilters({ role: value === ALL ? "" : value })}>
          <SelectTrigger aria-label={t("filters.role")} className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height) md:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("filters.allRoles")}</SelectItem>
            {SCHOOL_ROLES.map((value) => (
              <SelectItem key={value} value={value}>
                {tRoles(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status || ALL} onValueChange={(value) => setFilters({ status: value === ALL ? "" : value })}>
          <SelectTrigger aria-label={t("filters.status")} className="w-full rounded-(--button-radius) data-[size=default]:h-(--button-height) md:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("filters.allStatuses")}</SelectItem>
            {USER_STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {tCommon(`status.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loadFailed ? (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={Users}
            title={t("loadError.title")}
            description={t("loadError.description")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => users.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      ) : (
        <div className="flex flex-col gap-(--space-4)">
          <DataTable
            columns={columns}
            rows={users.data?.results ?? []}
            isLoading={users.isPending || outOfRange}
            caption={t("table.caption")}
            onRowClick={(user) => router.push(`/admin/users/${user.id}`)}
            className={users.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}
            empty={
              <EmptyState
                icon={Users}
                title={t("empty.title")}
                description={filtered ? t("empty.filtered") : undefined}
                action={
                  filtered ? (
                    <Button variant="outline" onClick={clearFilters} className="px-(--space-4)">
                      {t("filters.clear")}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {users.data && (
            <Pagination
              page={page}
              pageSize={ADMIN_USERS_PAGE_SIZE}
              total={users.data.count}
              onPageChange={(next) => setFilters({ page: next })}
              disabled={users.isPlaceholderData}
            />
          )}
        </div>
      )}

      <CreateUserModal key={createKey} open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
