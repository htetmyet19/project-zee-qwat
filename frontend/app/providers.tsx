"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import { shouldRetry } from "@/lib/query-retry";
import { isSessionExpired, loginRedirectFor } from "@/lib/session-expiry";

// The caches are created once, before the router is at hand, so their onError
// calls whatever handler the effect in Providers has installed.
const sessionExpiry: { handle: ((error: Error) => void) | null } = { handle: null };

function onError(error: Error) {
  sessionExpiry.handle?.(error);
}

export function Providers({
  children,
  locale,
  messages,
  timeZone,
}: {
  children: ReactNode;
  locale: string;
  messages: AbstractIntlMessages;
  timeZone: string;
}) {
  // One client per browser session, not per render.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError }),
        mutationCache: new MutationCache({ onError }),
        defaultOptions: { queries: { retry: shouldRetry } },
      }),
  );
  const router = useRouter();
  const pathname = usePathname();

  // Global session-expiry handling: any query or mutation that gets a 401
  // (signed out / session expired) drops the old session's cache and goes to
  // /login?next=<this page>. A 403 (signed in but not allowed) is left to the
  // page. Re-installed on every navigation, which resets `redirecting`.
  useEffect(() => {
    // Set after the first 401, so the burst of 401s from other queries on the
    // page (and refetches after clear()) don't redirect again.
    let redirecting = false;
    sessionExpiry.handle = (error) => {
      if (redirecting || !isSessionExpired(error)) {
        return;
      }
      const target = loginRedirectFor(window.location.pathname, window.location.search);
      if (target === null) {
        return; // Already on /login or /activate: never loop.
      }
      redirecting = true;
      queryClient.clear();
      router.replace(target);
    };
    return () => {
      sessionExpiry.handle = null;
    };
  }, [queryClient, router, pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
