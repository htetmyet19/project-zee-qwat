// Server-side: the signed-in person's position in Finance, for the sidebar.

import type { Position } from "./positions";

export async function fetchPosition(cookie: string | null): Promise<Position | null> {
  if (!cookie) return null;
  try {
    const response = await fetch(`${process.env.BACKEND_URL}/api/finance/me/`, { headers: { cookie, accept: "application/json" }, cache: "no-store" });
    return response.ok ? ((await response.json()) as { position: Position }).position : null;
  } catch {
    return null; // The page itself shows that the server cannot be reached.
  }
}
