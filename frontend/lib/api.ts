"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useToast } from "@/components/ui/Toast";
import type { Both, Ref, Text } from "./i18n";

export class ApiError extends Error {
  constructor(public status: number, public text: Both, public fields: Record<string, Both> = {}) {
    super(text.en);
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

export async function api<T>(path: string, body?: Body, method = body ? "POST" : "GET"): Promise<T> {
  const data = body && encode(body, method === "PATCH");
  const headers: Record<string, string> = {};
  if (typeof data === "string") headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRFToken"] = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] ?? "";
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, { method, body: data, headers });
  } catch {
    throw new ApiError(0, { en: "No connection. Check the internet and try again.", my: "ချိတ်ဆက်မှု မရှိပါ။ အင်တာနက်ကို စစ်ပြီး ပြန်ကြိုးစားပါ။" });
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const fallback = { en: "Something went wrong. Nothing was saved.", my: "တစ်ခုခု မှားသွားပါတယ်။ ဘာမှ မသိမ်းရသေးပါ။" };
    throw new ApiError(response.status, json?.message ?? fallback, json?.fields);
  }
  return json as T;
}

export type Params = Record<string, string | number | boolean | undefined | null>;
export const query = (params?: Params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

/**
 * Read from the finance API. `path` null means "not yet".
 * `keep` shows the old rows while the next page loads. Leave it off wherever the old answer could
 * belong to another student or account.
 */
export function useApi<T>(path: string | null, params?: Params, keep = false) {
  return useQuery({
    queryKey: ["finance", path, params],
    queryFn: () => api<T>(`finance/${path}${query(params)}`),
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
      const result = await api<T>(`finance/${path}`, body, method);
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
      if (error instanceof ApiError) toast([error.text.en, error.text.my], true);
      else throw error;
    }
  }
  return { busy, save, run };
}

export type MoneyAccount = Ref & { kind: "cash" | "bank" | "wallet"; is_active: boolean; number: string };
export type Lookups = {
  years: (Ref & { start: string; end: string })[];
  grades: Ref[];
  branches: Ref[];
  fee_categories: (Ref & { kind: string; one_time: boolean; optional: boolean })[];
  money_accounts: MoneyAccount[];
  expense_categories: Ref[];
  suppliers: Ref[];
  event_budgets: Ref[];
  accounts: (Ref & { type: string })[];
  staff: Ref[];
  receipt_note: Both;
};
const EMPTY: Lookups = {
  years: [], grades: [], branches: [], fee_categories: [], money_accounts: [], expense_categories: [], suppliers: [],
  event_budgets: [], accounts: [], staff: [], receipt_note: { en: "", my: "" },
};
export const useLookups = () => useApi<Lookups>("lookups").data ?? EMPTY;
