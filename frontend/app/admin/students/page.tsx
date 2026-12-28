"use client";

// Admin > Students: search and filter the school's student records, open one
// (record, login, current-year class and the actions on them), or create one.
// Filters and the page number live in the URL
// (?search=&year=&grade=&section=&status=&page=), so a reload or a shared
// link opens the same list. The year (default: the current one) chooses which
// enrolment the Class and Roll no. columns show, and which sections the
// section filter offers.

import { GraduationCap, ShieldAlert, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, Suspense, useEffect, useId, useRef, useState } from "react";

import { YearSelect, nativeSelectClassName } from "@/components/academics/YearSelect";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Pagination } from "@/components/Pagination";
import { SearchBar } from "@/components/SearchBar";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { readPage, useUrlFilters } from "@/hooks/use-url-filters";
import { defaultYearId, localName } from "@/lib/academic-helpers";
import { ApiError, DRF_PAGE_SIZE } from "@/lib/api";
import { useAcademicYears, useGrades, useSections } from "@/services/academics";
import { type StudentsParams, useStudents } from "@/services/students";
import type { AcademicYear, Student } from "@/types/api";

import { LeavingBadge } from "./LeavingBadge";
import { StudentDetailModal } from "./StudentDetailModal";
import { StudentFormModal } from "./StudentFormModal";

const STATUSES = ["active", "inactive"] as const;
const ID = /^[1-9]\d*$/;

// Ids stay strings here, as in the URL; "" means "all" (or, for year, the default year).
type Filters = { search: string; year: string; grade: string; section: string; status: string; page: number };

function readFilters(params: URLSearchParams): Filters {
  const id = (key: string) => {
    const value = params.get(key) ?? "";
    return ID.test(value) ? value : "";
  };
  const status = params.get("status") ?? "";
  return {
    search: params.get("search") ?? "",
    year: id("year"),
    grade: id("grade"),
    section: id("section"),
    status: (STATUSES as readonly string[]).includes(status) ? status : "",
    page: readPage(params),
  };
}

export default function StudentsPage() {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense fallback={<Loading />}>
      <StudentsPageContent />
    </Suspense>
  );
}

function StudentsPageContent() {
  const t = useTranslations("admin.students");
  const tAcademics = useTranslations("admin.academics");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { filters, setFilters } = useUrlFilters(readFilters);
  const gradeSelectId = useId();
  const sectionSelectId = useId();
  const statusSelectId = useId();
  // Where focus goes after a student is deleted (their row is gone).
  const createRef = useRef<HTMLButtonElement>(null);

  const years = useAcademicYears();
  const grades = useGrades();
  const yearList = years.data?.results ?? [];
  // A year from the URL that isn't one of the school's (deleted, or an old link) falls back to the default.
  const selectedYear: AcademicYear | undefined =
    yearList.find((year) => year.id === Number(filters.year)) ??
    yearList.find((year) => year.id === defaultYearId(yearList));
  const currentYear = yearList.find((year) => year.is_current);
  const sections = useSections({ academic_year: selectedYear?.id, grade: filters.grade ? Number(filters.grade) : undefined });

  // Bumping a key remounts the dialog, so each opening starts fresh.
  const [create, setCreate] = useState({ open: false, key: 0 });
  const [detail, setDetail] = useState<{ id: number | null; open: boolean; key: number }>({
    id: null,
    open: false,
    key: 0,
  });
  // SearchBar only reads its value on mount; "Clear filters" remounts it empty.
  const [searchBox, setSearchBox] = useState({ key: 0, initial: filters.search });

  function clearFilters() {
    setSearchBox((box) => ({ key: box.key + 1, initial: "" }));
    setFilters({ search: "", grade: "", section: "", status: "" });
  }

  const errorStatus = years.error instanceof ApiError ? years.error.status : null;

  const header = (forbidden: boolean) => (
    <div className="flex flex-col gap-(--space-4) sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-(length:--font-size-page) font-semibold">{tNav("students")}</h1>
        <p className="mt-(--space-1) text-muted-foreground">{t("subtitle")}</p>
      </div>
      {!forbidden && (
        <div className="flex flex-wrap gap-(--space-2)">
          <Button variant="outline" asChild className="px-(--space-4)">
            <Link href="/admin/students/guardians">
              <Users aria-hidden />
              {tNav("guardians")}
            </Link>
          </Button>
          <Button ref={createRef} className="px-(--space-4)" onClick={() => setCreate((state) => ({ open: true, key: state.key + 1 }))}>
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
    return <Forbidden header={header(true)} />;
  }

  if (years.isError && !years.data) {
    return (
      <div className="flex flex-col gap-(--space-6)">
        {header(false)}
        <LoadError onRetry={() => years.refetch()} />
      </div>
    );
  }

  const gradeList = grades.data?.results ?? [];
  const sectionList = sections.data?.results ?? [];
  // An id from an old link that isn't in its list isn't sent (the select shows "All").
  const gradeId =
    filters.grade && (grades.isPending || gradeList.some((g) => g.id === Number(filters.grade)))
      ? Number(filters.grade)
      : undefined;
  const sectionId =
    filters.section && (sections.isPending || sectionList.some((s) => s.id === Number(filters.section)))
      ? Number(filters.section)
      : undefined;
  const filtered = Boolean(filters.search || gradeId || sectionId || filters.status);

  return (
    <div className="flex min-w-0 flex-col gap-(--space-6)">
      {header(false)}

      <div className="flex flex-col gap-(--space-3)">
        <SearchBar
          key={searchBox.key}
          value={searchBox.initial}
          onChange={(value) => setFilters({ search: value })}
          label={t("search.label")}
          placeholder={t("search.placeholder")}
          className="md:max-w-sm"
        />
        <div className="grid gap-(--space-3) sm:grid-cols-2 lg:grid-cols-4">
          {yearList.length > 0 && (
            <YearSelect
              years={yearList}
              value={selectedYear?.id}
              // Sections belong to one year, so the section filter starts again.
              onChange={(id) => setFilters({ year: String(id), section: "" })}
              label={tAcademics("yearSelect.label")}
              className="sm:w-auto"
            />
          )}
          <FilterSelect
            id={gradeSelectId}
            label={t("filters.grade")}
            value={gradeId ? String(gradeId) : ""}
            onChange={(value) => setFilters({ grade: value, section: "" })}
            allLabel={t("filters.allGrades")}
            options={gradeList.map((grade) => ({ value: String(grade.id), label: localName(grade.name, grade.name_my, locale) }))}
          />
          <FilterSelect
            id={sectionSelectId}
            label={t("filters.section")}
            value={sectionId ? String(sectionId) : ""}
            onChange={(value) => setFilters({ section: value })}
            allLabel={t("filters.allSections")}
            options={sectionList.map((section) => ({
              value: String(section.id),
              label: localName(section.display_name, section.display_name_my, locale),
            }))}
          />
          <FilterSelect
            id={statusSelectId}
            label={t("filters.status")}
            value={filters.status}
            onChange={(value) => setFilters({ status: value })}
            allLabel={t("filters.allStatuses")}
            options={STATUSES.map((status) => ({ value: status, label: tCommon(`status.${status}`) }))}
          />
        </div>
      </div>

      {years.isPending ? (
        <Loading />
      ) : (
        <StudentResults
          params={{
            search: filters.search,
            academic_year: selectedYear?.id,
            grade: gradeId,
            section: sectionId,
            status: (filters.status || undefined) as StudentsParams["status"],
            page: filters.page,
          }}
          filtered={filtered}
          onClearFilters={clearFilters}
          onPageChange={(page) => setFilters({ page })}
          onCreate={() => setCreate((state) => ({ open: true, key: state.key + 1 }))}
          onOpen={(student) => setDetail((state) => ({ id: student.id, open: true, key: state.key + 1 }))}
        />
      )}

      <StudentFormModal
        key={`create-${create.key}`}
        open={create.open}
        onOpenChange={(open) => setCreate((state) => ({ ...state, open }))}
      />
      <StudentDetailModal
        key={`detail-${detail.key}`}
        studentId={detail.id}
        open={detail.open}
        onOpenChange={(open) => setDetail((state) => ({ ...state, open }))}
        currentYear={currentYear}
        afterDeleteFocus={createRef}
      />
    </div>
  );
}

interface StudentResultsProps {
  params: StudentsParams & { page: number };
  filtered: boolean;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
  onCreate: () => void;
  onOpen: (student: Student) => void;
}

/** The students table and its pages. Mounted once the years are loaded, so the first request already has the year. */
function StudentResults({ params, filtered, onClearFilters, onPageChange, onCreate, onOpen }: StudentResultsProps) {
  const t = useTranslations("admin.students");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const students = useStudents(params);

  // A page number past the end (an old link, or rows removed since) is a 404
  // from DRF: start again from page 1.
  const outOfRange = students.error instanceof ApiError && students.error.status === 404 && params.page > 1;
  useEffect(() => {
    if (outOfRange) {
      onPageChange(1);
    }
  }, [outOfRange, onPageChange]);

  const errorStatus = students.error instanceof ApiError ? students.error.status : null;
  if (errorStatus === 401) {
    return <Loading />;
  }
  if (errorStatus === 403) {
    return <Forbidden />;
  }
  if (students.isError && !students.data && !outOfRange) {
    return <LoadError onRetry={() => students.refetch()} />;
  }

  const columns: DataTableColumn<Student>[] = [
    {
      key: "admissionNo",
      header: t("table.admissionNo"),
      cell: (student) => student.admission_no,
      className: "whitespace-nowrap",
    },
    {
      key: "name",
      header: t("table.name"),
      cell: (student) => (
        <div className="flex flex-col">
          <span className="font-medium">{student.full_name}</span>
          {student.name_my && (
            <span lang="my" className="text-muted-foreground">
              {student.name_my}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "class",
      header: t("table.class"),
      cell: (student) =>
        student.enrollment ? (
          <div className="flex flex-col items-start gap-(--space-1)">
            <span>{localName(student.enrollment.section_name, student.enrollment.section_name_my, locale)}</span>
            {student.enrollment.end_date && <LeavingBadge endDate={student.enrollment.end_date} />}
          </div>
        ) : (
          <span className="text-muted-foreground">{t("notEnrolled")}</span>
        ),
    },
    {
      key: "rollNo",
      header: t("table.rollNo"),
      cell: (student) => student.enrollment?.roll_no ?? <span aria-hidden>—</span>,
    },
    {
      key: "login",
      header: t("table.login"),
      cell: (student) =>
        student.user ? student.user.email : <span className="text-muted-foreground">{t("noLogin")}</span>,
    },
    {
      key: "status",
      header: t("table.status"),
      cell: (student) => (
        <ToneBadge tone={student.is_active ? "success" : "neutral"}>
          {tCommon(student.is_active ? "status.active" : "status.inactive")}
        </ToneBadge>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-(--space-4)">
      <DataTable
        columns={columns}
        rows={students.data?.results ?? []}
        isLoading={students.isPending || outOfRange}
        caption={t("table.caption")}
        onRowClick={onOpen}
        className={students.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}
        empty={
          filtered ? (
            <EmptyState
              icon={GraduationCap}
              title={t("empty.filtered")}
              description={t("empty.filteredHint")}
              action={
                <Button variant="outline" onClick={onClearFilters} className="px-(--space-4)">
                  {t("filters.clear")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={GraduationCap}
              title={t("empty.none")}
              description={t("empty.noneHint")}
              action={
                <Button onClick={onCreate} className="px-(--space-4)">
                  {t("create")}
                </Button>
              }
            />
          )
        }
      />
      {students.data && (
        <Pagination
          page={params.page}
          pageSize={DRF_PAGE_SIZE}
          total={students.data.count}
          onPageChange={onPageChange}
          disabled={students.isPlaceholderData}
        />
      )}
    </div>
  );
}

/** A labelled native select with an "All …" choice (value ""). */
function FilterSelect({
  id,
  label,
  value,
  onChange,
  allLabel,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex min-w-0 flex-col gap-(--space-2)">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={nativeSelectClassName}>
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Forbidden({ header }: { header?: ReactNode }) {
  const t = useTranslations("admin.students");
  return (
    <div className="flex flex-col gap-(--space-6)">
      {header}
      <section className="rounded-(--card-radius) border bg-card">
        <EmptyState icon={ShieldAlert} title={t("forbidden.title")} description={t("forbidden.description")} role="alert" />
      </section>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("admin.students");
  const tCommon = useTranslations("common");
  return (
    <section className="rounded-(--card-radius) border bg-card">
      <EmptyState
        icon={GraduationCap}
        title={t("loadError.title")}
        description={t("loadError.description")}
        role="alert"
        action={
          <Button variant="outline" onClick={onRetry} className="px-(--space-4)">
            {tCommon("retry")}
          </Button>
        }
      />
    </section>
  );
}
