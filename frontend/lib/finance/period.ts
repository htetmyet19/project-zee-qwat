import { today } from "./i18n";

export type Span = "month" | "last" | "year" | "own";

/** First and last day for the quick choices, so nobody has to type dates. */
export function span(kind: Span): [string, string] {
  const now = today();
  const [year, month] = now.split("-").map(Number);
  if (kind === "last") {
    const end = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
    return [`${end.slice(0, 8)}01`, end];
  }
  return [kind === "year" ? `${year}-01-01` : `${now.slice(0, 8)}01`, now];
}
