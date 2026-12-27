"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useToast } from "@/components/finance/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { Both, Ref, Text } from "./i18n";

/** An error with a text the clerk can read. `fields` holds the problems of single form fields. */
export class FinanceError extends ApiError {
  constructor(status: number, public text: Text | Both, public fields: Record<string, Text | Both> = {}) {
    super(status, null);
    this.name = "FinanceError";
  }
}

type Body = Record<string, unknown>;

function encode(body: Body, keepEmpty: boolean): BodyInit {
  const entries = Object.entries(body).filter(([, v]) => v !== undefined && v !== null && (keepEmpty || v !== ""));
  if (!entries.some(([, v]) => v instanceof File)) return JSON.stringify(Object.fromEntries(entries));
  const form = new FormData();
  for (const [key, value] of entries) form.append(key, value instanceof File ? value : typeof value === "object" ? JSON.stringify(value) : String(value));
  return form;
}

type Refusal = { message?: Both; fields?: Record<string, Both> } | null;

/** `path` is what follows /api/finance/, without the last slash. It may end in a query (?a=b). */
export async function api<T>(path: string, body?: Body, method = body ? "POST" : "GET"): Promise<T> {
  try {
    return await apiFetch<T>(url(path), { method, body: body && encode(body, method === "PATCH") });
  } catch (error) {
    if (!(error instanceof ApiError)) throw new FinanceError(0, "common.noConnectionCheckTheInternetAnd");
    const { message, fields } = (typeof error.data === "object" && (error.data as Refusal)) || {};
    throw new FinanceError(error.status, message ?? "common.somethingWentWrongNothingWasSaved", fields);
  }
}

export type Params = Record<string, string | number | boolean | undefined | null>;
const query = (params?: Params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

/** The address of a Finance endpoint, also for files that are opened with a link. */
export const url = (path: string, params?: Params) => {
  const [place, search] = path.split("?");
  return `/api/finance/${place}/${search ? `?${search}` : query(params)}`;
};

/**
 * Read from the finance API. `path` null means "not yet".
 * `keep` shows the old rows while the next page loads. Leave it off wherever the old answer could
 * belong to another student or account.
 */
export function useApi<T>(path: string | null, params?: Params, keep = false) {
  return useQuery({
    queryKey: ["finance", path, params],
    queryFn: () => api<T>(`${path}${query(params)}`),
    enabled: path !== null,
    // Only rows of the same list may stay: rows of another list have other fields and would break the table.
    placeholderData: keep ? (old, before) => (before?.queryKey[1] === path ? old : undefined) : undefined,
  });
}

export type Page<T> = { count: number; results: T[] };

/** Write to the finance API, refresh everything on screen, and say what happened. */
export function useAction() {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function save<T>(path: string, body: Body = {}, done?: Text, method = "POST"): Promise<T> {
    setBusy(true);
    try {
      const result = await api<T>(path, body, method);
      await client.invalidateQueries({ queryKey: ["finance"] });
      if (done) toast(done);
      return result;
    } finally {
      setBusy(false);
    }
  }
  /** For plain buttons: errors go to the toast. Returns undefined when it failed. */
  async function run<T>(path: string, body?: Body, done?: Text, method?: string) {
    try {
      return await save<T>(path, body, done, method);
    } catch (error) {
      if (error instanceof FinanceError) toast(error.text, true);
      else throw error;
    }
  }
  return { busy, save, run };
}

export type MoneyAccount = Ref & { kind: "cash" | "bank" | "wallet"; is_active: boolean; number: string; qr: boolean };
export type Lookups = {
  years: (Ref & { start: string; end: string; current: boolean })[];
  grades: Ref[];
  fee_categories: (Ref & { kind: string; one_time: boolean; optional: boolean })[];
  money_accounts: MoneyAccount[];
  expense_categories: Ref[];
  suppliers: Ref[];
  event_budgets: Ref[];
  accounts: (Ref & { type: string })[];
  receipt_note: Both;
};
const EMPTY: Lookups = {
  years: [], grades: [], fee_categories: [], money_accounts: [], expense_categories: [], suppliers: [],
  event_budgets: [], accounts: [], receipt_note: { en: "", my: "" },
};
export const useLookups = () => useApi<Lookups>("lookups").data ?? EMPTY;
/** The school year that is going on now, as set by the school admin. */
export const currentYear = (look: Lookups) => look.years.find((y) => y.current) ?? look.years[0];
