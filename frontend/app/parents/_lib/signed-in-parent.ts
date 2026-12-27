import "server-only";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { fetchMeWithCookie } from "@/lib/server-me";
import type { Me } from "@/types/api";

/**
 * The signed-in parent, asked from Django every time. proxy.ts already guards
 * the pages, but a Server Action can be called directly, so it is no protection
 * for saving a payment. While a page is drawn, only the first call asks Django.
 */
export const getSignedInParent = cache(async (): Promise<Me> => {
  const me = await fetchMeWithCookie((await headers()).get("cookie"));
  if (me?.role !== "parent") {
    notFound();
  }
  return me;
});
