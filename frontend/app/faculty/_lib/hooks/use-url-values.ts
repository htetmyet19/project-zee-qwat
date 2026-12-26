import { type UrlFilters, useUrlFilters } from "@/hooks/use-url-filters";

const readAll = (params: URLSearchParams): UrlFilters => ({ ...Object.fromEntries(params), page: 1 });

/**
 * Keeps a page's choices (which student, which day) in the address, so reload,
 * Back and links from Search all open the same thing. Faculty pages show whole
 * lists, so this is the shared useUrlFilters without its page number.
 */
export function useUrlValues() {
  const { filters, setFilters } = useUrlFilters(readAll);
  return [
    (key: string) => String(filters[key] ?? ""),
    (changes: Record<string, string>) => setFilters(changes as Partial<UrlFilters>),
  ] as const;
}
