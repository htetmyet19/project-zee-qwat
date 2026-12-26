import { ApiError } from "@/lib/api";

const MAX_RETRIES = 3;

/**
 * TanStack Query retry policy. A 4xx (bad input, signed out, forbidden, not
 * found, rate limited) won't change on a retry; network errors and 5xx might.
 */
export function shouldRetry(failureCount: number, error: Error): boolean {
  if (error instanceof ApiError && error.status < 500) {
    return false;
  }
  return failureCount < MAX_RETRIES;
}
