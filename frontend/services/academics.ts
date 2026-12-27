// Academic setup: /api/admin/academic-years|terms|grades|sections|subjects|
// curriculum|teaching-assignments|teacher-options/, plus the shared save and
// delete mutations that the students page also uses for students and enrolments.

import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { listQueryString } from "@/lib/academic-helpers";
import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import { DASHBOARD_SUMMARY_KEY } from "@/services/admin-users";
import { STUDENTS_KEY } from "@/services/students";
import type {
  AcademicYear,
  CurriculumEntry,
  CurriculumSet,
  Grade,
  Paginated,
  PersonOption,
  Section,
  Subject,
  TeachingAssignment,
  Term,
} from "@/types/api";

/** Root of every academic setup query. Every academic or student change invalidates it. */
export const ACADEMICS_KEY = ["academics"] as const;

/** The records `useSaveRecord` and `useDeleteRecord` work on: `/api/admin/<resource>/`. */
export type RecordResource =
  | "academic-years"
  | "terms"
  | "grades"
  | "sections"
  | "subjects"
  | "teaching-assignments"
  | "students"
  | "enrollments";

/**
 * One page of a reference list, with the API's ordering. Reference lists use
 * page size 200, so one page is the whole list (the contract's known limit).
 * Errors with `ApiError` 400 for a non-integer filter, 403 for a signed-in
 * user who isn't a school admin.
 */
function useReferenceList<T>(resource: string, params: Record<string, number | undefined> = {}, enabled = true) {
  const qs = listQueryString(params);
  return useQuery({
    queryKey: [...ACADEMICS_KEY, resource, qs],
    queryFn: () => apiFetch<Paginated<T>>(`/api/admin/${resource}/${qs}`),
    enabled,
  });
}

/** The school's academic years, newest start date first. */
export function useAcademicYears() {
  return useReferenceList<AcademicYear>("academic-years");
}

/** A year's terms (or all terms with no year), earliest first. Pass `enabled` false to wait, e.g. until a modal opens. */
export function useTerms(params: { academic_year?: number }, enabled = true) {
  return useReferenceList<Term>("terms", params, enabled);
}

/** The school's grades, by `order`, then name. */
export function useGrades() {
  return useReferenceList<Grade>("grades");
}

/** Sections, filtered by year and grade, by grade order, grade name, then section name. */
export function useSections(params: { academic_year?: number; grade?: number }) {
  return useReferenceList<Section>("sections", params);
}

/** The school's subjects, by name. */
export function useSubjects() {
  return useReferenceList<Subject>("subjects");
}

/**
 * Every page of a list, following `next` until it is null, as one list (`next`
 * null). DRF's `next` is an absolute URL, so only its path and query are used:
 * requests stay same-origin. `count` is the last page's. A page that fails
 * fails the whole list.
 */
async function fetchAllPages<T>(path: string): Promise<Paginated<T>> {
  const first = await apiFetch<Paginated<T>>(path);
  const results = [...first.results];
  let count = first.count;
  let next = first.next;
  while (next) {
    const url = new URL(next, window.location.origin);
    const more = await apiFetch<Paginated<T>>(`${url.pathname}${url.search}`);
    results.push(...more.results);
    count = more.count;
    next = more.next;
  }
  return { count, next: null, previous: null, results };
}

/**
 * Curriculum rows (one per grade and subject), filtered by year and grade, by
 * grade order, then subject name. Unlike the other reference lists it loads
 * every page: the curriculum grid saves each grade's whole subject set, so a
 * missing row would be deleted. Check `results.length === count` before saving.
 */
export function useCurriculum(params: { academic_year?: number; grade?: number }) {
  const qs = listQueryString(params);
  return useQuery({
    queryKey: [...ACADEMICS_KEY, "curriculum", qs],
    queryFn: () => fetchAllPages<CurriculumEntry>(`/api/admin/curriculum/${qs}`),
  });
}

/** Who teaches which subject in which section, filtered by year, section and teacher. */
export function useTeachingAssignments(params: { academic_year?: number; section?: number; teacher?: number }) {
  return useReferenceList<TeachingAssignment>("teaching-assignments", params);
}

/** Active faculty of the school, by name: the class teacher and teacher pickers. A plain array, not paginated. */
export function useTeacherOptions() {
  return useQuery({
    queryKey: [...ACADEMICS_KEY, "teacher-options"],
    queryFn: () => apiFetch<PersonOption[]>("/api/admin/teacher-options/"),
  });
}

/** An unsafe (CSRF-protected) request; fetches the CSRF cookie first if the browser has none yet. */
async function send<T>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

/**
 * After any academic or student change: refetch every academic and student
 * query, and the dashboard counts (enrolling or leaving changes the student
 * count). Not awaited, so the caller isn't held back by the refetch.
 */
function afterChange(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ACADEMICS_KEY });
  void queryClient.invalidateQueries({ queryKey: STUDENTS_KEY });
  void queryClient.invalidateQueries({ queryKey: DASHBOARD_SUMMARY_KEY });
}

/**
 * Creates (no `id`: POST `/api/admin/<resource>/`) or updates (PATCH
 * `/api/admin/<resource>/<id>/`) a record and returns the server's copy.
 * Errors with `ApiError` 400: `{field: [msg]}` for invalid input or
 * `{"detail": msg}` for a business rule or race (see `academicMessageKey`).
 */
export function useSaveRecord<T>(resource: RecordResource) {
  const queryClient = useQueryClient();
  return useMutation<T, Error, { id?: number; data: object }>({
    mutationFn: ({ id, data }) =>
      id === undefined
        ? send<T>(`/api/admin/${resource}/`, "POST", data)
        : send<T>(`/api/admin/${resource}/${id}/`, "PATCH", data),
    onSuccess: () => afterChange(queryClient),
  });
}

/**
 * Deletes a record (204). A record still in use gives `ApiError` 400
 * `{"detail", "used_by"}` (see `usedByEntries`) and nothing is deleted; other
 * refusals (the current year) give `{"detail": msg}`.
 */
export function useDeleteRecord(resource: RecordResource) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => send<void>(`/api/admin/${resource}/${id}/`, "DELETE"),
    onSuccess: () => afterChange(queryClient),
  });
}

/** Makes a year the school's current one (the others stop being current) and returns it. */
export function useSetCurrentYear() {
  const queryClient = useQueryClient();
  return useMutation<AcademicYear, Error, number>({
    mutationFn: (id) => send<AcademicYear>(`/api/admin/academic-years/${id}/set-current/`, "POST"),
    onSuccess: () => afterChange(queryClient),
  });
}

/**
 * Replaces a grade's subjects for a year (PUT `/api/admin/curriculum/`) and
 * returns the saved set, ids sorted. Removing a subject that still has teacher
 * assignments gives `ApiError` 400 `{"detail": msg}` (`curriculumHasTeachers`).
 */
export function useSetCurriculum() {
  const queryClient = useQueryClient();
  return useMutation<CurriculumSet, Error, CurriculumSet>({
    mutationFn: (set) => send<CurriculumSet>("/api/admin/curriculum/", "PUT", set),
    onSuccess: () => afterChange(queryClient),
  });
}
