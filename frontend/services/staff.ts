// Faculty Management: staff records (/api/admin/staff/) and staff attendance
// (/api/admin/staff-attendance/). Errors are `ApiError`s; show their messages
// with staffMessageText (lib/staff-helpers.ts).

import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { listQueryString } from "@/lib/academic-helpers";
import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import type { Paginated } from "@/types/api";
import type {
  DayEntry,
  DaySheet,
  MonthView,
  StaffAccountOption,
  StaffMember,
  StaffStatus,
  StaffType,
  StaffWrite,
} from "@/types/staff";

/** Root of every staff record query. */
export const STAFF_KEY = ["staff"] as const;

/** Root of every staff attendance query (days and months). */
export const STAFF_ATTENDANCE_KEY = ["staff-attendance"] as const;

// A type, not an interface, so it fits listQueryString's Record parameter.
export type StaffListParams = {
  search?: string;
  staff_type?: StaffType;
  /** Left out: everyone. */
  status?: StaffStatus;
  login?: "linked" | "none";
  page?: number;
};

/**
 * One page (20 rows) of the school's staff records, by name, then staff code.
 * Keeps the previous page on screen while the next one loads. Errors with
 * `ApiError` 404 for a page past the end, 403 for a signed-in user who isn't a
 * school admin.
 */
export function useStaffList(params: StaffListParams) {
  const qs = listQueryString(params);
  return useQuery({
    queryKey: [...STAFF_KEY, "list", qs],
    queryFn: () => apiFetch<Paginated<StaffMember>>(`/api/admin/staff/${qs}`),
    placeholderData: keepPreviousData,
  });
}

/**
 * The logins a staff record may link: active faculty, finance and school admin
 * logins no record uses, by name then email. A plain array. Pass `enabled`
 * false to wait, e.g. until the form opens.
 */
export function useStaffAccountOptions(enabled: boolean) {
  return useQuery({
    queryKey: [...STAFF_KEY, "account-options"],
    queryFn: () => apiFetch<StaffAccountOption[]>("/api/admin/staff/account-options/"),
    enabled,
  });
}

/** A CSRF-protected request; fetches the CSRF cookie first if the browser has none yet. */
async function send<T>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

/**
 * After any change: refetch every staff and staff attendance query. A record's
 * name or dates show on the attendance sheets, and marks decide what a record
 * may change, so both always go together.
 */
function invalidateAll(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: STAFF_KEY });
  void queryClient.invalidateQueries({ queryKey: STAFF_ATTENDANCE_KEY });
}

/**
 * Creates (no `id`) or updates a staff record and returns it. An update is a
 * PATCH without `user` (the server ignores it there; use link / unlink).
 * Errors with `ApiError` 400: field errors `{"<field>": [msg]}` or `{"detail": msg}`.
 */
export function useSaveStaff() {
  const queryClient = useQueryClient();
  return useMutation<StaffMember, Error, { id?: number; body: StaffWrite }>({
    mutationFn: ({ id, body }) => {
      if (id === undefined) {
        return send<StaffMember>("POST", "/api/admin/staff/", body);
      }
      const patch: StaffWrite = { ...body };
      delete patch.user;
      return send<StaffMember>("PATCH", `/api/admin/staff/${id}/`, patch);
    },
    onSuccess: () => invalidateAll(queryClient),
  });
}

/**
 * Deletes a staff record. Errors with `ApiError` 400
 * `{"detail", "used_by": {"staffattendance": n}}` when it has marks (`usedByEntries`).
 */
export function useDeleteStaff() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => send<void>("DELETE", `/api/admin/staff/${id}/`),
    onSuccess: () => invalidateAll(queryClient),
  });
}

/** Links a login to a staff record and returns the record. `ApiError` 400 `{"user": [msg]}` or `{"detail": msg}`. */
export function useLinkStaffAccount() {
  const queryClient = useQueryClient();
  return useMutation<StaffMember, Error, { id: number; user: number }>({
    mutationFn: ({ id, user }) => send<StaffMember>("POST", `/api/admin/staff/${id}/link-account/`, { user }),
    onSuccess: () => invalidateAll(queryClient),
  });
}

/** Removes a staff record's login (the record is kept) and returns the record. `ApiError` 400 `noAccount` if none. */
export function useUnlinkStaffAccount() {
  const queryClient = useQueryClient();
  return useMutation<StaffMember, Error, number>({
    mutationFn: (id) => send<StaffMember>("POST", `/api/admin/staff/${id}/unlink-account/`),
    onSuccess: () => invalidateAll(queryClient),
  });
}

/** The query key of the day sheet for `date`. */
export function staffDayKey(date: string) {
  return [...STAFF_ATTENDANCE_KEY, "day", date] as const;
}

/** The day sheet for `date` (`YYYY-MM-DD`). A future date is `ApiError` 400 `{"date": [msg]}`. */
export function useStaffDay(date: string) {
  return useQuery({
    queryKey: staffDayKey(date),
    queryFn: () => apiFetch<DaySheet>(`/api/admin/staff-attendance/day/?date=${encodeURIComponent(date)}`),
  });
}

/**
 * Saves a day's changed marks, all or nothing, and shows the fresh sheet at
 * once. Errors with `ApiError` 400: `{"detail": msg}` (closed month, future
 * day) or `{"detail": msg, "rows": {"<staff id>": msg}}` (`rowErrorKey`). A
 * refused save refetches the sheet, so a month another admin just closed shows
 * as closed (the caller keeps its staged marks).
 */
export function useSaveStaffDay() {
  const queryClient = useQueryClient();
  return useMutation<DaySheet, Error, { date: string; entries: DayEntry[] }>({
    mutationFn: (body) => send<DaySheet>("PUT", "/api/admin/staff-attendance/day/", body),
    onSuccess: (sheet, { date }) => {
      queryClient.setQueryData(staffDayKey(date), sheet);
      invalidateAll(queryClient);
    },
    onError: (_err, { date }) => {
      void queryClient.invalidateQueries({ queryKey: staffDayKey(date) });
    },
  });
}

/** One month's figures per person, and whether it's closed or can be. */
export function useStaffMonth(year: number, month: number) {
  return useQuery({
    queryKey: [...STAFF_ATTENDANCE_KEY, "month", year, month],
    queryFn: () => apiFetch<MonthView>(`/api/admin/staff-attendance/month/?year=${year}&month=${month}`),
  });
}

/**
 * Closes a month (it can't be reopened) and shows the closed month at once.
 * Errors with `ApiError` 400 `{"detail": msg}` (`alreadyClosed`, `closeTooEarly`, `nothingMarked`).
 */
export function useCloseStaffMonth() {
  const queryClient = useQueryClient();
  return useMutation<MonthView, Error, { year: number; month: number }>({
    mutationFn: (body) => send<MonthView>("POST", "/api/admin/staff-attendance/month/close/", body),
    onSuccess: (view, { year, month }) => {
      queryClient.setQueryData([...STAFF_ATTENDANCE_KEY, "month", year, month], view);
      invalidateAll(queryClient);
    },
  });
}
