// School admin user management: /api/admin/users/ (backend SchoolUserViewSet).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import type { CreatedSchoolUser, Paginated, SchoolUser, SchoolUserInput } from "@/types/api";

/** Root of every admin-users query. Invalidate it after any user change. */
export const ADMIN_USERS_KEY = ["admin-users"] as const;

/** DRF `PAGE_SIZE` in backend/config/settings.py; the list API doesn't send it. */
export const ADMIN_USERS_PAGE_SIZE = 20;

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

async function createUser(input: SchoolUserInput): Promise<CreatedSchoolUser> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<CreatedSchoolUser>("/api/admin/users/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Creates a pending user and returns it with its one-time activation link.
 * Errors with `ApiError` 400: `{"detail": msg}` for a business rule (e.g. the
 * email is taken) or `{field: [msg]}` for invalid input.
 */
export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createUser,
    // Not awaited: the "User created" view shouldn't wait for the list refetch.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_KEY });
    },
  });
}
