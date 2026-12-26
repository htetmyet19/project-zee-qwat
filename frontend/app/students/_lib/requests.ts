// Leave & Requests: real API, backend/apps/student_portal.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { ApiError, apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import type { Paginated } from "@/types/api";

import { type IsoDate, LEAVE_REASONS, REQUEST_TYPES, type RequestType, type StudentRequest } from "./types";

const URL = "/api/student/requests/";
const KEY = ["student", "requests"] as const;
export const REQUESTS_PAGE_SIZE = 20;

export const usesStartDate = (type: RequestType) =>
  type === "leave" || type === "attendance_correction";
export const needsReason = (type: RequestType, leaveReason: string | null) =>
  type !== "leave" || leaveReason === "other";

/** Messages are translation keys under `students.requests.errors`. */
export const requestSchema = z
  .object({
    type: z.enum(REQUEST_TYPES),
    start_date: z.string(),
    end_date: z.string(),
    // A radio group gives null until one is chosen.
    leave_reason: z.enum(["", ...LEAVE_REASONS]).nullable(),
    guardian_informed: z.boolean(),
    reason: z.string().trim().max(1000, "reasonLong"),
  })
  .superRefine((value, ctx) => {
    const fail = (path: keyof typeof value, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (usesStartDate(value.type) && !value.start_date) {
      fail("start_date", "dateRequired");
    }
    if (value.type === "leave") {
      if (!value.end_date) {
        fail("end_date", "dateRequired");
      } else if (value.start_date && value.end_date < value.start_date) {
        fail("end_date", "dateOrder");
      }
      if (!value.leave_reason) {
        fail("leave_reason", "leaveReasonRequired");
      }
      if (!value.guardian_informed) {
        fail("guardian_informed", "guardianRequired");
      }
    }
    if (!value.reason && needsReason(value.type, value.leave_reason)) {
      fail("reason", "reasonRequired");
    }
  });
export type RequestForm = z.infer<typeof requestSchema>;

/** A new form. Leave usually starts today, so today is already filled in. */
export function blankForm(type: RequestType, today: IsoDate): RequestForm {
  const day = type === "leave" ? today : "";
  return { type, start_date: day, end_date: day, leave_reason: "", guardian_informed: false, reason: "" };
}

/** Leaves out answers that belong to another type of request. */
export function toPayload(form: RequestForm) {
  if (form.type === "leave") {
    return form;
  }
  const { type, reason, start_date } = form;
  return usesStartDate(type) ? { type, reason, start_date } : { type, reason };
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  if (!getCookie("csrftoken")) {
    await ensureCsrf();
  }
  return apiFetch<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function useRequests(page: number) {
  return useQuery({
    queryKey: [...KEY, page],
    queryFn: () => apiFetch<Paginated<StudentRequest>>(`${URL}?page=${page}`),
    placeholderData: keepPreviousData,
  });
}

export function useSubmitRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (form: RequestForm) => post<StudentRequest>(URL, toPayload(form)),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  });
}

export function useCancelRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => post<StudentRequest>(`${URL}${id}/cancel/`),
    // Also after an error: staff may have just reviewed it.
    onSettled: () => client.invalidateQueries({ queryKey: KEY }),
  });
}

/** Field names the server rejected, so the form can mark them. */
export function rejectedFields(error: unknown): (keyof RequestForm)[] {
  if (!(error instanceof ApiError) || typeof error.data !== "object" || error.data === null) {
    return [];
  }
  const data = error.data;
  return requestSchema.keyof().options.filter((name) => name in data);
}
