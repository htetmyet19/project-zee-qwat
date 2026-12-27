// Data hooks for the Faculty portal, and the only place its pages get data from.
//
// Pull request 1: everything is sample data and nothing is sent anywhere.
// PR 2: switch back to apiFetch; delete sample-data.ts and sample-api.ts.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { ApiError } from "@/lib/api";

import type { FileRef } from "./types";

const KEY = "faculty";

/** Sample data must never look like real records, so production builds refuse it. */
const SAMPLE_DATA_ALLOWED =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_FACULTY_SAMPLE_DATA === "1";

async function sample() {
  if (!SAMPLE_DATA_ALLOWED) {
    throw new ApiError(503, { code: "not_connected" });
  }
  return import("./sample-api");
}

/**
 * Starts the sample again when the teacher leaves the portal. Logging out does
 * that without reloading the tab, and the next person must not see the edits.
 */
export function useSampleReset() {
  useEffect(
    () => () => {
      if (SAMPLE_DATA_ALLOWED) {
        void import("./sample-api").then(({ resetSample }) => resetSample());
      }
    },
    [],
  );
}

/** Reads one path, such as "classes/". Pass null to wait until the path is known. */
export function useFacultyQuery<T>(path: string | null) {
  return useQuery({
    queryKey: [KEY, path],
    queryFn: async () => (await sample()).sampleGet<T>(path!),
    enabled: path !== null,
    staleTime: 30_000,
    retry: false, // the sample never recovers by itself; PR 2: remove, the shared retry rule applies
  });
}

export interface Send {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
}

export async function send<T>(request: Send): Promise<T> {
  return (await sample()).sampleSend<T>(request);
}

/** Writes, then refreshes every Faculty screen that shows related data (counts, lists, status). */
export function useSend<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send<T>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Returns a reference to attach by ID in the next request. The sample keeps only the name and size. */
export async function uploadFile(file: File): Promise<FileRef> {
  return (await sample()).sampleUpload(file);
}

/** Where a file can be downloaded, or null when it cannot. Sample files have no content. */
export function fileUrl(id: string): string | null {
  void id;
  return null;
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
