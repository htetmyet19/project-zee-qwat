"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ToastProvider } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { LanguageProvider, type Lang } from "@/lib/i18n";

export function Providers({ lang, children }: { lang: Lang; children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({
      defaultOptions: { queries: { staleTime: 15_000, retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400) } },
    }),
  );
  return <QueryClientProvider client={client}><LanguageProvider initial={lang}><ToastProvider>{children}</ToastProvider></LanguageProvider></QueryClientProvider>;
}
