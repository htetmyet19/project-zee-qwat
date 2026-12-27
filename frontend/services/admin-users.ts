// School admin user management: /api/admin/users/ (backend SchoolUserViewSet),
// plus the audit log and dashboard counts built on the same user changes.

import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import { ME_QUERY_KEY } from "@/services/auth";
import type {
  ActivatedSchoolUser,
  AuditLog,
  CreatedSchoolUser,
  DashboardSummary,
  LoginEvent,
  Paginated,
  PasswordReset,
  SchoolUser,
  SchoolUserInput,
  SchoolUserPatch,
} from "@/types/api";

/** Root of every admin-users query. Invalidate it after any user change. */
export const ADMIN_USERS_KEY = ["admin-users"] as const;

/** The dashboard counts. Academic changes (enrolling, leaving) invalidate it too. */
export const DASHBOARD_SUMMARY_KEY = [...ADMIN_USERS_KEY, "dashboard-summary"] as const;

/** One user's query key; their login history lives under it. */
function userKey(id: number) {
  return [...ADMIN_USERS_KEY, "detail", id] as const;
}

export interface SchoolUsersParams {
  search?: string;
  role?: string;
  status?: string;
  page?: number;
}

/** `?search=..&role=..` with empty values and page 1 left out. */
export function schoolUsersQueryString({ search, role, status, page }: SchoolUsersParams): string {
  const query = new URLSearchParams();
  const trimmed = search?.trim();
  if (trimmed) query.set("search", trimmed);
  if (role) query.set("role", role);
  if (status) query.set("status", status);
  if (page && page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `?${text}` : "";
}

/**
 * One page of the admin's school users, ordered by name. Errors with
 * `ApiError` 403 for a signed-in user who isn't a school admin (401 is handled
 * globally in app/providers.tsx). Keeps the previous page on screen while the
 * next one loads.
 */
export function useSchoolUsers(params: SchoolUsersParams) {
  const qs = schoolUsersQueryString(params);
  return useQuery({
    queryKey: [...ADMIN_USERS_KEY, "list", qs],
    queryFn: () => apiFetch<Paginated<SchoolUser>>(`/api/admin/users/${qs}`),
    placeholderData: keepPreviousData,
  });
}

/** An unsafe (CSRF-protected) request; fetches the CSRF cookie first if the browser has none yet. */
async function send<T>(path: string, method: "POST" | "PATCH", body?: unknown): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

/**
 * After any user change: show the server's copy of the user at once (so the
 * status badge updates without waiting), then refetch every admin-users query
 * (lists, this user, their login history) and the signed-in user, so the
 * header and profile menu update when admins edit their own name or email.
 * Not awaited, so a result such as a one-time link isn't held back by the
 * refetch.
 */
function afterUserChange(queryClient: QueryClient, user?: SchoolUser) {
  if (user) {
    queryClient.setQueryData(userKey(user.id), user);
  }
  void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_KEY });
  void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
}

/**
 * Creates a pending user and returns it with its one-time activation link.
 * Errors with `ApiError` 400: `{"detail": msg}` for a business rule (e.g. the
 * email is taken) or `{field: [msg]}` for invalid input.
 */
export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SchoolUserInput) => send<CreatedSchoolUser>("/api/admin/users/", "POST", input),
    onSuccess: () => afterUserChange(queryClient),
  });
}

/**
 * One user of the admin's school. Errors with `ApiError` 404 for an unknown id
 * or another school's user, 403 for a signed-in user who isn't a school admin.
 * Pass a non-positive id (e.g. an unparseable URL segment) to skip the request.
 */
export function useSchoolUser(id: number) {
  return useQuery({
    queryKey: userKey(id),
    queryFn: () => apiFetch<SchoolUser>(`/api/admin/users/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  });
}

/**
 * Saves changes to a user; send only the fields that changed. Errors with
 * `ApiError` 400: `{"detail": msg}` for a business rule (duplicate email, own
 * role, role not allowed, no permission) or `{field: [msg]}` for invalid input.
 * Changing a pending user's email cancels their activation link.
 */
export function useUpdateUser(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: SchoolUserPatch) => send<SchoolUser>(`/api/admin/users/${id}/`, "PATCH", changes),
    onSuccess: (user) => afterUserChange(queryClient, user),
  });
}

/** What each account action returns. */
export interface UserActionResults {
  activate: ActivatedSchoolUser;
  deactivate: SchoolUser;
  "reset-password": PasswordReset;
}

export type UserAction = keyof UserActionResults;

/**
 * An account action on a user: `activate` (may return a new activation link),
 * `deactivate`, or `reset-password` (returns a new one-time link; the user
 * becomes pending). Business rules come back as `ApiError` 400 `{"detail": msg}`.
 */
export function useUserAction<A extends UserAction>(id: number, action: A) {
  const queryClient = useQueryClient();
  return useMutation<UserActionResults[A], Error, void>({
    mutationFn: () => send<UserActionResults[A]>(`/api/admin/users/${id}/${action}/`, "POST"),
    onSuccess: (result) => {
      const data = result as UserActionResults[UserAction];
      const user = "status" in data ? data : "user" in data ? data.user : undefined;
      afterUserChange(queryClient, user);
    },
  });
}

/** One page of a user's sign-in attempts, newest first. Keeps the previous page on screen while the next loads. */
export function useLoginHistory(id: number, page: number) {
  const qs = page > 1 ? `?page=${page}` : "";
  return useQuery({
    queryKey: [...userKey(id), "login-history", page],
    queryFn: () => apiFetch<Paginated<LoginEvent>>(`/api/admin/users/${id}/login-history/${qs}`),
    placeholderData: keepPreviousData,
  });
}

export interface AuditLogsParams {
  /** One of `AUDIT_ACTIONS` (lib/audit-format.ts); the API answers 400 for anything else. */
  action?: string;
  /** Only entries about this user (target id). */
  user?: number;
  page?: number;
}

/** `?action=..&user=..` with empty values and page 1 left out. */
export function auditLogsQueryString({ action, user, page }: AuditLogsParams): string {
  const query = new URLSearchParams();
  if (action) query.set("action", action);
  if (user) query.set("user", String(user));
  if (page && page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `?${text}` : "";
}

/**
 * One page of the school's audit log, newest first. Lives under
 * ADMIN_USERS_KEY, so it refetches after any user change. Errors with
 * `ApiError` 403 for a signed-in user who isn't a school admin.
 */
export function useAuditLogs(params: AuditLogsParams) {
  const qs = auditLogsQueryString(params);
  return useQuery({
    queryKey: [...ADMIN_USERS_KEY, "audit-logs", qs],
    queryFn: () => apiFetch<Paginated<AuditLog>>(`/api/admin/audit-logs/${qs}`),
    placeholderData: keepPreviousData,
  });
}

/**
 * Active students, teachers and staff in the admin's school. Lives under
 * ADMIN_USERS_KEY, so creating or deactivating a user refreshes it. Errors
 * with `ApiError` 403 for a signed-in user who isn't a school admin.
 */
export function useDashboardSummary() {
  return useQuery({
    queryKey: DASHBOARD_SUMMARY_KEY,
    queryFn: () => apiFetch<DashboardSummary>("/api/admin/dashboard/summary/"),
  });
}
