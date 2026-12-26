// Data hooks for the Faculty portal. Every request goes through the shared
// apiFetch, so it uses the Next proxy, the session cookie and the CSRF token.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import type { FileRef } from "@/app/faculty/_lib/types";

const BASE = "/api/teacher/";
const KEY = "faculty";

/** Reads /api/teacher/<path>. Pass null to wait until the path is known. */
export function useFacultyQuery<T>(path: string | null) {
  return useQuery({
    queryKey: [KEY, path],
    queryFn: () => apiFetch<T>(`${BASE}${path}`),
    enabled: path !== null,
    staleTime: 30_000,
  });
}

export interface Send {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
}

export async function send<T>({ method, path, body }: Send): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(`${BASE}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** Writes, then refreshes every Faculty screen that shows related data (counts, lists, status). */
export function useSend<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send<T>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Stores a private file and returns its reference; attach it by ID in the next request. */
export async function uploadFile(file: File): Promise<FileRef> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<FileRef>(`${BASE}files/`, {
    method: "POST",
    body: file,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=utf-8''${encodeURIComponent(file.name)}`,
    },
  });
}

export function fileUrl(id: string): string {
  return `${BASE}files/${id}/`;
}

/**
 * Unsaved work that survives moving between pages. It is kept in memory only
 * (never in browser storage) and useLogout() clears it with the other queries.
 */
export function useDraft<T>(key: string): [T | undefined, (value: T | undefined) => void] {
  const queryClient = useQueryClient();
  const queryKey = ["faculty-draft", key];
  const { data } = useQuery<T | null>({
    queryKey,
    queryFn: () => null,
    enabled: false,
    gcTime: Infinity,
    staleTime: Infinity,
  });
  return [data ?? undefined, (value) => queryClient.setQueryData(queryKey, value ?? null)];
}
