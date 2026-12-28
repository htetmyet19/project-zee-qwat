// Guardians and their links to students (admin slice 5):
// /api/admin/guardians/ and /api/admin/guardian-links/.

import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { listQueryString } from "@/lib/academic-helpers";
import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import { STUDENTS_KEY } from "@/services/students";
import type { Paginated, PersonOption } from "@/types/api";
import type { Guardian, GuardianInput, GuardianLink, GuardianLinkCreate, LinkFlags } from "@/types/guardians";

/**
 * Root of every guardian query. It sits under STUDENTS_KEY, so a renamed or
 * deleted student (which invalidates STUDENTS_KEY) refreshes the guardian
 * screens too. Guardian changes invalidate this key only.
 */
export const GUARDIANS_KEY = [...STUDENTS_KEY, "guardians"] as const;

/**
 * One page of the school's guardians (20 rows), by name, then phone. `search`
 * matches the name, Burmese name, email or phone ("09 123" finds 09123…).
 * Keeps the previous page on screen while the next one loads. Errors with
 * `ApiError` 404 for a page past the end, 403 for a user who isn't a school admin.
 */
export function useGuardians(params: { search?: string; page?: number }, enabled = true) {
  const qs = listQueryString(params);
  return useQuery({
    queryKey: [...GUARDIANS_KEY, "list", qs],
    queryFn: () => apiFetch<Paginated<Guardian>>(`/api/admin/guardians/${qs}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One guardian with their linked students. Pass null to skip the request (nothing selected). */
export function useGuardian(id: number | null) {
  return useQuery({
    queryKey: [...GUARDIANS_KEY, "detail", id],
    queryFn: () => apiFetch<Guardian>(`/api/admin/guardians/${id}/`),
    enabled: id !== null,
  });
}

/**
 * A student's or a guardian's links, the fee payer first, then by guardian
 * name. Page size 200, so one page is the whole list. Errors with `ApiError`
 * 400 for a non-integer filter.
 */
export function useGuardianLinks(params: { student?: number; guardian?: number }, enabled = true) {
  const qs = listQueryString(params);
  return useQuery({
    queryKey: [...GUARDIANS_KEY, "links", qs],
    queryFn: () => apiFetch<Paginated<GuardianLink>>(`/api/admin/guardian-links/${qs}`),
    enabled,
  });
}

/**
 * Active parent accounts with no guardian record, by name then email: the
 * only accounts `link-account` accepts. A plain array, not paginated. Pass
 * `enabled` false to wait, e.g. until the link dialog opens.
 */
export function useGuardianAccountOptions(enabled: boolean) {
  return useQuery({
    queryKey: [...GUARDIANS_KEY, "account-options"],
    queryFn: () => apiFetch<PersonOption[]>("/api/admin/guardians/account-options/"),
    enabled,
  });
}

/** An unsafe (CSRF-protected) request; fetches the CSRF cookie first if the browser has none yet. */
async function send<T>(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

/**
 * After any guardian change: refetch every guardian query (lists, a student's
 * links, the guardian dialog, account options). Not awaited, so the caller
 * isn't held back by the refetch.
 */
function afterChange(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: GUARDIANS_KEY });
}

/**
 * Links a guardian to a student: an existing one (`guardian`) or a new record
 * (`new_guardian`). Ticking `pays_fees` moves the payer from the student's
 * other link. Errors with `ApiError` 400: field errors, with the new
 * guardian's nested under `new_guardian` (see `linkErrorToFieldErrors`), or
 * `{"detail": msg}` for a race (`alreadyLinked`, `payerRace`).
 */
export function useCreateGuardianLink() {
  const queryClient = useQueryClient();
  return useMutation<GuardianLink, Error, GuardianLinkCreate>({
    mutationFn: (data) => send<GuardianLink>("/api/admin/guardian-links/", "POST", data),
    onSuccess: () => afterChange(queryClient),
  });
}

/** Changes a link's relation or flags and returns the link. A race gives `ApiError` 400 `{"detail": msg}` (`payerRace`). */
export function useUpdateGuardianLink() {
  const queryClient = useQueryClient();
  return useMutation<GuardianLink, Error, { id: number; data: Partial<LinkFlags> }>({
    mutationFn: ({ id, data }) => send<GuardianLink>(`/api/admin/guardian-links/${id}/`, "PATCH", data),
    onSuccess: () => afterChange(queryClient),
  });
}

/** Unlinks a guardian from a student (204; always allowed). The guardian record stays. */
export function useDeleteGuardianLink() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => send<void>(`/api/admin/guardian-links/${id}/`, "DELETE"),
    onSuccess: () => afterChange(queryClient),
  });
}

/** Saves a guardian's details and returns the guardian. Errors with `ApiError` 400 `{field: [msg]}`. */
export function useSaveGuardian() {
  const queryClient = useQueryClient();
  return useMutation<Guardian, Error, { id: number; data: GuardianInput }>({
    mutationFn: ({ id, data }) => send<Guardian>(`/api/admin/guardians/${id}/`, "PATCH", data),
    onSuccess: () => afterChange(queryClient),
  });
}

/**
 * Deletes a guardian (204). One still linked to a student gives `ApiError` 400
 * `{"detail", "used_by": {"guardianlink": n}}` (see `usedByEntries`) and nothing is deleted.
 */
export function useDeleteGuardian() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => send<void>(`/api/admin/guardians/${id}/`, "DELETE"),
    onSuccess: () => afterChange(queryClient),
  });
}

/**
 * Links a parent login to a guardian and returns the guardian. Errors with
 * `ApiError` 400: `{"user": [msg]}` for an account that can't be linked, or
 * `{"detail": msg}` (`accountTaken`, `unlinkFirst`).
 */
export function useLinkGuardianAccount() {
  const queryClient = useQueryClient();
  return useMutation<Guardian, Error, { id: number; user: number }>({
    mutationFn: ({ id, user }) => send<Guardian>(`/api/admin/guardians/${id}/link-account/`, "POST", { user }),
    onSuccess: () => afterChange(queryClient),
  });
}

/** Removes a guardian's parent login and returns the guardian. `ApiError` 400 `{"detail": msg}` (`noAccount`) if none. */
export function useUnlinkGuardianAccount() {
  const queryClient = useQueryClient();
  return useMutation<Guardian, Error, number>({
    mutationFn: (id) => send<Guardian>(`/api/admin/guardians/${id}/unlink-account/`, "POST"),
    onSuccess: () => afterChange(queryClient),
  });
}
