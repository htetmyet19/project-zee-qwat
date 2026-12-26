// The only place pages get read-only data from. Each hook uses sample data
// today. When a module publishes its API, replace that hook's loader with
// `apiFetch(...)`; the pages don't change.

import { useQuery } from "@tanstack/react-query";

type Mocks = typeof import("./mocks");

/** Sample data must never look like real records, so production builds refuse it. */
const SAMPLE_DATA_ALLOWED =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_STUDENT_SAMPLE_DATA === "1";

function useSample<T>(name: string, load: (mocks: Mocks) => T) {
  return useQuery({
    queryKey: ["student", "sample", name],
    retry: false,
    queryFn: async () => {
      if (!SAMPLE_DATA_ALLOWED) {
        throw new Error(`The API for "${name}" is not connected yet.`);
      }
      return load(await import("./mocks"));
    },
  });
}

// Admin module
export const useDetails = () => useSample("details", (m) => m.details());
export const useTimetable = () => useSample("timetable", (m) => m.timetable());
export const useNotices = () => useSample("notices", (m) => m.notices());
// Faculty module
export const useAttendance = () => useSample("attendance", (m) => m.attendance());
export const useExams = () => useSample("exams", (m) => m.exams());
export const useResults = () => useSample("results", (m) => m.results());
// Finance module
export const useInvoices = () => useSample("invoices", (m) => m.invoices());
export const usePayments = () => useSample("payments", (m) => m.payments());
