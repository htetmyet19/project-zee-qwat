import { usePathname, useSearchParams } from "next/navigation";

/**
 * Keeps a page's choices (which student, which day) in the address, so reload,
 * Back and links from Search all open the same thing. replaceState updates
 * useSearchParams without asking the server again.
 */
export function useUrlValues() {
  const params = useSearchParams();
  const pathname = usePathname();
  function set(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
    }
    window.history.replaceState(null, "", next.size > 0 ? `${pathname}?${next}` : pathname);
  }
  return [(key: string) => params.get(key) ?? "", set] as const;
}
