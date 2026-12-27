// Admin's Finance Oversight: reads Finance's own API (/api/finance/approvals|
// dashboard|reports|<kind>s/<id>/) and posts approve / reject. Errors are
// Finance's bilingual `{"message": {"en", "my"}}` (see `financeErrorMessage`).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch, ensureCsrf, getCookie } from "@/lib/api";
import { detailPath, isKnownKind, type KnownKind, reportPath } from "@/lib/finance-oversight";
import type {
  ApprovalDetailMap,
  ApprovalRow,
  Decision,
  DecisionResult,
  FinanceDashboard,
  FinanceReport,
  ReportName,
} from "@/types/finance-oversight";

/** Root of every Finance Oversight query. A decision invalidates all of it. */
export const FINANCE_OVERSIGHT_KEY = ["finance-oversight"] as const;

/**
 * What waits for a decision: at most 50 rows per kind, newest first. The page
 * shell, the Approvals tab and the dashboard card share this one query. Any
 * `ApiError` 400 means Finance isn't set up for the school (`financeSetupState`).
 */
export function useFinanceApprovals() {
  return useQuery({
    queryKey: [...FINANCE_OVERSIGHT_KEY, "approvals"],
    queryFn: () => apiFetch<ApprovalRow[]>("/api/finance/approvals/"),
  });
}

/** Where the money is today: account balances, this month, budget use. */
export function useFinanceDashboard() {
  return useQuery({
    queryKey: [...FINANCE_OVERSIGHT_KEY, "dashboard"],
    queryFn: () => apiFetch<FinanceDashboard>("/api/finance/dashboard/"),
  });
}

/** One Finance report for the dates; keeps the last report on screen while new dates load. */
export function useFinanceReport(params: { name: ReportName; start: string; end: string }, enabled: boolean) {
  const { name, start, end } = params;
  return useQuery({
    queryKey: [...FINANCE_OVERSIGHT_KEY, "report", name, start, end],
    queryFn: () => apiFetch<FinanceReport>(reportPath(name, start, end)),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/**
 * One request's details. Runs only when `enabled` and the kind is one Admin
 * knows, so it can be called for every row and an unknown kind makes no request.
 * The result is the union of the known shapes: narrow it by the row's kind.
 */
export function useApprovalDetail(kind: string, id: number, enabled: boolean) {
  return useQuery({
    queryKey: [...FINANCE_OVERSIGHT_KEY, "detail", kind, id],
    queryFn: () => {
      // Never reached for an unknown kind (`enabled` is false); this narrows `kind`.
      if (!isKnownKind(kind)) throw new Error(`No detail view for "${kind}"`);
      return apiFetch<ApprovalDetailMap[KnownKind]>(detailPath(kind, id));
    },
    enabled: enabled && isKnownKind(kind),
  });
}

/**
 * Approves or rejects one request and returns its new status. Finance refuses
 * with `ApiError` 400 (already decided, or a note that is too long), 403 (this
 * admin may not decide it) or 404. Success or not, every Finance Oversight
 * query refetches, so a list that was out of date catches up.
 */
export function useDecideApproval() {
  const queryClient = useQueryClient();
  return useMutation<DecisionResult, Error, { kind: string; id: number; decision: Decision; note: string }>({
    mutationFn: async ({ kind, id, decision, note }) => {
      if (!getCookie("csrftoken")) {
        await ensureCsrf();
      }
      return apiFetch<DecisionResult>(`/api/finance/approvals/${encodeURIComponent(kind)}/${id}/${decision}/`, {
        method: "POST",
        body: JSON.stringify({ note }),
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: FINANCE_OVERSIGHT_KEY });
    },
  });
}
