// The UI language lives in the NEXT_LOCALE cookie (no locale in the URL);
// i18n/request.ts reads it on the server.

import type { Locale } from "@/i18n/request";

export const LOCALE_COOKIE = "NEXT_LOCALE";

/**
 * Remembers the language for a year. The caller then runs `router.refresh()`
 * so server components render again in the new language.
 */
export function setLocaleCookie(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** The language choices, in menu order; `label` is the key under `language` in messages. */
export const LANGUAGES = [
  { locale: "en", label: "english" },
  { locale: "my", label: "burmese" },
] as const satisfies readonly { locale: Locale; label: string }[];
