// Data hooks for the Faculty portal, and the only place its pages get data from.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";

import type { FileRef } from "./types";

const KEY = "faculty";
const API = "/api/teacher/";

/** Reads one path, such as "classes/". Pass null to wait until the path is known. */
export function useFacultyQuery<T>(path: string | null) {
  return useQuery({
    queryKey: [KEY, path],
    queryFn: () => apiFetch<T>(API + path),
    enabled: path !== null,
    staleTime: 30_000,
  });
}

export interface Send {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
}

/** A CSRF-protected request; fetches the CSRF cookie first if the browser has none yet. */
async function write<T>(path: string, init: RequestInit): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(API + path, init);
}

export function send<T>({ method, path, body }: Send): Promise<T> {
  return write<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** Writes, then refreshes every Faculty screen that shows related data (counts, lists, status). */
export function useSend<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send<T>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Stores the file privately and returns a reference to attach by ID in the next request. */
export function uploadFile(file: File): Promise<FileRef> {
  const body = new FormData();
  body.append("file", file);
  return write<FileRef>("files/", { method: "POST", body });
}

/** Where a file is downloaded. The API checks again that this teacher may open it. */
export function fileUrl(id: string): string {
  return `${API}files/${encodeURIComponent(id)}/`;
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
