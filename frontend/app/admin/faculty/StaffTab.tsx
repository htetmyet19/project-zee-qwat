"use client";

// The Staff tab: the school's staff records with a search box and the type,
// status and login filters (all in the URL, read by `readStaffPageFilters`),
// "Add staff member", and a row click to open the edit form. Status defaults
// to active staff: `status` "" asks for `active`, "all" asks for everyone.

import { ShieldAlert, UserPlus, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Pagination } from "@/components/Pagination";
import { SearchBar } from "@/components/SearchBar";
import { type StatusTone, ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError, DRF_PAGE_SIZE } from "@/lib/api";
import { displayName, displayPosition, readStaffPageFilters, staffBadges, type StaffPageFilters } from "@/lib/staff-helpers";
import { type StaffListParams, useStaffList } from "@/services/staff";
import type { StaffMember, StaffStatus } from "@/types/staff";

import { StaffFormModal } from "./StaffFormModal";

const STATUS_TONES: Record<StaffStatus, StatusTone> = {
  active: "success",
  left: "info",
  inactive: "neutral",
};

/** The list request for the URL's filters: no status means active staff, "all" means everyone. */
function listParams(filters: StaffPageFilters): StaffListParams {
  return {
    search: filters.search || undefined,
    staff_type: filters.type || undefined,
    status: filters.status === "" ? "active" : filters.status === "all" ? undefined : filters.status,
    login: filters.login || undefined,
    page: filters.page,
  };
}

export function StaffTab() {
  const t = useTranslations("admin.staff");
  const tRoles = useTranslations("roles");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { filters, setFilters } = useUrlFilters(readStaffPageFilters);
  const typeId = useId();
  const statusId = useId();
  const loginId = useId();
  // Focus lands here after an add, and after a delete (the row is gone).
  const addRef = useRef<HTMLButtonElement>(null);

  // Bumping the key remounts the form, so each opening starts fresh.
  const [form, setForm] = useState<{ staff: StaffMember | null; open: boolean; key: number }>({
    staff: null,
    open: false,
    key: 0,
  });
  const [notice, setNotice] = useState("");
  // SearchBar only reads its value on mount; "Show all staff" remounts it empty.
  const [searchBox, setSearchBox] = useState({ key: 0, initial: filters.search });

  const params = listParams(filters);
  const list = useStaffList(params);

  // A page past the end (an old link, or rows removed since) is a 404 from DRF: start again from page 1.
  const outOfRange = list.error instanceof ApiError && list.error.status === 404 && filters.page > 1;
  useEffect(() => {
    if (outOfRange) {
      setFilters({ page: 1 });
    }
  }, [outOfRange, setFilters]);

  function openForm(staff: StaffMember | null) {
    setForm((state) => ({ staff, open: true, key: state.key + 1 }));
  }

  function clearFilters() {
    setSearchBox((box) => ({ key: box.key + 1, initial: "" }));
    setFilters({ search: "", type: "", status: "", login: "" });
  }

  const errorStatus = list.error instanceof ApiError ? list.error.status : null;
  // Signed out: app/providers.tsx is already redirecting to /login.
  if (errorStatus === 401) {
    return <Loading />;
  }
  if (errorStatus === 403) {
    return (
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState icon={ShieldAlert} title={t("forbidden.title")} description={t("forbidden.description")} role="alert" />
      </section>
    );
  }

  const filtered = Boolean(filters.search || filters.type || filters.status || filters.login);

  const columns: DataTableColumn<StaffMember>[] = [
    { key: "code", header: t("list.columns.code"), cell: (s) => s.staff_code, className: "whitespace-nowrap" },
    {
      key: "name",
      header: t("list.columns.name"),
      cell: (s) => {
        const shown = displayName(s, locale);
        // Both names side by side when both exist: the other language's one underneath.
        const other = s.name_my.trim() ? (shown === s.full_name ? s.name_my : s.full_name) : "";
        return (
          <div className="flex min-w-40 flex-col">
            <span className="font-medium">{shown}</span>
            {other && (
              <span lang={other === s.name_my ? "my" : "en"} className="text-muted-foreground">
                {other}
              </span>
            )}
          </div>
        );
      },
    },
    { key: "position", header: t("list.columns.position"), cell: (s) => displayPosition(s, locale) },
    {
      key: "type",
      header: t("list.columns.type"),
      cell: (s) => t(`staffType.${s.staff_type}`),
      className: "whitespace-nowrap",
    },
    { key: "phone", header: t("list.columns.phone"), cell: (s) => s.phone, className: "whitespace-nowrap" },
    {
      key: "login",
      header: t("list.columns.login"),
      cell: (s) =>
        s.user ? (
          t("list.loginRole", { email: s.user.email, role: tRoles(s.user.role) })
        ) : (
          <span className="text-muted-foreground">{t("list.noLogin")}</span>
        ),
    },
    {
      key: "status",
      header: t("list.columns.status"),
      cell: (s) => (
        <div className="flex flex-wrap gap-(--space-1)">
          <ToneBadge tone={STATUS_TONES[s.status]}>{t(`status.${s.status}`)}</ToneBadge>
          {staffBadges(s)
            .filter((badge) => badge === "loginInactive" || badge === "loginRoleChanged")
            .map((badge) => (
              <ToneBadge key={badge} tone="warning">
                {t(`badges.${badge}`)}
              </ToneBadge>
            ))}
        </div>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-(--space-4)">
      <div className="flex flex-col gap-(--space-3) sm:flex-row sm:items-center sm:justify-between">
        <SearchBar
          key={searchBox.key}
          value={searchBox.initial}
          onChange={(value) => setFilters({ search: value })}
          label={t("list.searchLabel")}
          placeholder={t("list.searchPlaceholder")}
          className="md:max-w-sm"
        />
        <Button ref={addRef} className="px-(--space-4)" onClick={() => openForm(null)}>
          <UserPlus aria-hidden />
          {t("list.add")}
        </Button>
      </div>

      <div className="grid gap-(--space-3) sm:grid-cols-3">
        <FilterSelect
          id={typeId}
          label={t("list.typeFilter")}
          value={filters.type}
          onChange={(value) => setFilters({ type: value as StaffPageFilters["type"] })}
          options={[
            { value: "", label: t("list.allTypes") },
            { value: "teaching", label: t("staffType.teaching") },
            { value: "non_teaching", label: t("staffType.non_teaching") },
          ]}
        />
        <FilterSelect
          id={statusId}
          label={t("list.statusFilter")}
          value={filters.status}
          onChange={(value) => setFilters({ status: value as StaffPageFilters["status"] })}
          options={[
            { value: "", label: t("status.active") },
            { value: "left", label: t("status.left") },
            { value: "inactive", label: t("status.inactive") },
            { value: "all", label: t("list.allStatuses") },
          ]}
        />
        <FilterSelect
          id={loginId}
          label={t("list.loginFilter")}
          value={filters.login}
          onChange={(value) => setFilters({ login: value as StaffPageFilters["login"] })}
          options={[
            { value: "", label: t("list.allLogins") },
            { value: "linked", label: t("list.linked") },
            { value: "none", label: t("list.noLogin") },
          ]}
        />
      </div>

      <p role="status" className={notice ? "text-(--success)" : "sr-only"}>
        {notice}
      </p>

      {list.isError && !list.data && !outOfRange ? (
        <section className="rounded-(--card-radius) border bg-card">
          <EmptyState
            icon={Users}
            title={t("loadError.title")}
            description={t("loadError.description")}
            role="alert"
            action={
              <Button variant="outline" onClick={() => list.refetch()} className="px-(--space-4)">
                {tCommon("retry")}
              </Button>
            }
          />
        </section>
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={list.data?.results ?? []}
            isLoading={list.isPending || outOfRange}
            caption={t("list.caption")}
            onRowClick={(s) => openForm(s)}
            className={list.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}
            empty={
              filtered ? (
                <EmptyState
                  icon={Users}
                  title={t("list.emptyFiltered")}
                  action={
                    <Button variant="outline" onClick={clearFilters} className="px-(--space-4)">
                      {t("list.clearFilters")}
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Users}
                  title={t("list.empty.title")}
                  description={t("list.empty.description")}
                  action={
                    <Button onClick={() => openForm(null)} className="px-(--space-4)">
                      {t("list.add")}
                    </Button>
                  }
                />
              )
            }
          />
          {list.data && (
            <Pagination
              page={filters.page}
              pageSize={DRF_PAGE_SIZE}
              total={list.data.count}
              onPageChange={(page) => setFilters({ page })}
              disabled={list.isPlaceholderData}
            />
          )}
        </>
      )}

      <StaffFormModal
        key={form.key}
        staff={form.staff}
        open={form.open}
        onOpenChange={(open) => setForm((state) => ({ ...state, open }))}
        onDone={({ kind, name }) => setNotice(t(`list.${kind}`, { name }))}
        returnFocusTo={addRef}
      />
    </div>
  );
}

/** A labelled native select; the first option is the default. */
function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex min-w-0 flex-col gap-(--space-2)">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={nativeSelectClassName}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
