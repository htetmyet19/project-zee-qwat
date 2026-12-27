// Browser-side client for the Django API. Requests go to same-origin `/api/...`
// paths, which next.config.ts rewrites to Django, so session and CSRF cookies
// work without CORS.

const SAFE_METHODS = new Set(["GET", "HEAD"]);

/**
 * Rows per page of every paginated list API: DRF's `PAGE_SIZE` in
 * backend/config/settings.py (lib/api.test.ts checks they match). The API
 * doesn't send it, so pass it to <Pagination pageSize>.
 */
export const DRF_PAGE_SIZE = 20;

export class ApiError extends Error {
  status: number;
  /** Parsed JSON body, the raw text if the body isn't JSON, or `null` if empty. */
  data: unknown;

  constructor(status: number, data: unknown) {
    super(`API request failed with status ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function getCookie(name: string, cookieString?: string): string | null {
  const source = cookieString ?? (typeof document === "undefined" ? "" : document.cookie);
  for (const part of source.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

// Django returns HTML for some errors (e.g. its default CSRF 403 page), so
// never assume the body is JSON.
function parseBody(text: string): unknown {
  if (text === "") {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);

  // Only a string body is ours to label as JSON. For FormData, Blob,
  // URLSearchParams and ArrayBuffer the browser sets the right type itself
  // (multipart/form-data needs its boundary), so leave it unset.
  if (typeof init?.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!SAFE_METHODS.has(method)) {
    const csrfToken = getCookie("csrftoken");
    if (csrfToken && !headers.has("X-CSRFToken")) {
      headers.set("X-CSRFToken", csrfToken);
    }
  }

  const response = await fetch(path, { ...init, method, headers, credentials: "same-origin" });

  if (response.status === 204) {
    return undefined as T;
  }
  const data = parseBody(await response.text());
  if (!response.ok) {
    throw new ApiError(response.status, data);
  }
  return data as T;
}

/** Makes Django set the `csrftoken` cookie; call before the first unsafe request. */
export async function ensureCsrf(): Promise<void> {
  await apiFetch<unknown>("/api/auth/csrf/");
}
