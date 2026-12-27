// Student records: /api/admin/students/ lists, details and account linking.
// Creating, editing and deleting students and enrolments go through
// useSaveRecord / useDeleteRecord in services/academics.ts.

import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { listQueryString } from "@/lib/academic-helpers";
import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import type { Paginated, PersonOption, Student } from "@/types/api";

/** Root of every student query. Every academic or student change invalidates it. */
export const STUDENTS_KEY = ["students"] as const;

// A type, not an interface, so it fits listQueryString's Record parameter.
export type StudentsParams = {
  search?: string;
  /** Default (left out): the current year. Each student's `enrollment` is the one in this year. */
  academic_year?: number;
  grade?: number;
  section?: number;
  status?: "active" | "inactive";
  page?: number;
};

/**
 * One page of the school's students, by name, then admission number, with
 * each one's enrolment in the selected year (including students who left).
 * Pages hold `DRF_PAGE_SIZE` (lib/api.ts) rows. Keeps the previous page on
 * screen while the next one loads. Errors with `ApiError` 404 for a page past
 * the end, 400 for an unknown `status`, 403 for a signed-in user who isn't a
 * school admin.
 */
export function useStudents(params: StudentsParams) {
  const qs = listQueryString(params);
  return useQuery({
    queryKey: [...STUDENTS_KEY, "list", qs],
    queryFn: () => apiFetch<Paginated<Student>>(`/api/admin/students/${qs}`),
    placeholderData: keepPreviousData,
  });
}

/** One student, with their current-year enrolment. Pass null to skip the request (nothing selected). */
export function useStudent(id: number | null) {
  return useQuery({
    queryKey: [...STUDENTS_KEY, "detail", id],
    queryFn: () => apiFetch<Student>(`/api/admin/students/${id}/`),
    enabled: id !== null,
  });
}

/**
 * Active student-role accounts not linked to any student, by name then email:
 * the only accounts `link-account` accepts. A plain array, not paginated.
 * Pass `enabled` false to wait, e.g. until the link modal opens.
 */
export function useAccountOptions(enabled: boolean) {
  return useQuery({
    queryKey: [...STUDENTS_KEY, "account-options"],
    queryFn: () => apiFetch<PersonOption[]>("/api/admin/students/account-options/"),
    enabled,
  });
}

/** A CSRF-protected POST; fetches the CSRF cookie first if the browser has none yet. */
async function post<T>(path: string, body?: unknown): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
}

/**
 * After linking or unlinking: show the server's copy of the student at once,
 * then refetch every student query (lists, details, account options). A link
 * changes no academic data or dashboard count.
 */
function afterLinkChange(queryClient: QueryClient, student: Student) {
  queryClient.setQueryData([...STUDENTS_KEY, "detail", student.id], student);
  void queryClient.invalidateQueries({ queryKey: STUDENTS_KEY });
}

/**
 * Links a student-role account to a student and returns the student. Errors
 * with `ApiError` 400: `{"user": [msg]}` for an account that can't be linked,
 * or `{"detail": msg}` (`accountTaken`, `unlinkFirst`).
 */
export function useLinkAccount() {
  const queryClient = useQueryClient();
  return useMutation<Student, Error, { id: number; user: number }>({
    mutationFn: ({ id, user }) => post<Student>(`/api/admin/students/${id}/link-account/`, { user }),
    onSuccess: (student) => afterLinkChange(queryClient, student),
  });
}

/** Removes a student's linked account and returns the student. `ApiError` 400 `{"detail": msg}` (`noAccount`) if none. */
export function useUnlinkAccount() {
  const queryClient = useQueryClient();
  return useMutation<Student, Error, number>({
    mutationFn: (id) => post<Student>(`/api/admin/students/${id}/unlink-account/`),
    onSuccess: (student) => afterLinkChange(queryClient, student),
  });
}
