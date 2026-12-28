// School settings: GET/PATCH /api/admin/school-settings/ (school admins only).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import { ME_QUERY_KEY } from "@/services/auth";
import type { SchoolSettings, SchoolSettingsUpdate } from "@/types/school-settings";

export const SCHOOL_SETTINGS_KEY = ["school-settings"] as const;

/**
 * The signed-in admin's school settings (the defaults if never saved). Errors
 * with `ApiError` 403 for a signed-in user who isn't a school admin.
 */
export function useSchoolSettings() {
  return useQuery({
    queryKey: SCHOOL_SETTINGS_KEY,
    queryFn: () => apiFetch<SchoolSettings>("/api/admin/school-settings/"),
  });
}

/**
 * Saves any subset of the writable fields (PATCH) and returns the server's
 * copy, which then replaces the cached settings. `me` is refetched too, since
 * it carries the school's names. Errors with `ApiError` 400
 * `{field: [msg]}` (see `settingsFormErrors`).
 */
export function useSaveSchoolSettings() {
  const queryClient = useQueryClient();
  return useMutation<SchoolSettings, Error, SchoolSettingsUpdate>({
    mutationFn: async (body) => {
      if (!getCookie("csrftoken")) {
        await ensureCsrf();
      }
      return apiFetch<SchoolSettings>("/api/admin/school-settings/", { method: "PATCH", body: JSON.stringify(body) });
    },
    onSuccess: (data) => {
      queryClient.setQueryData(SCHOOL_SETTINGS_KEY, data);
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
