// Switching the UI language, used by the switch on the login page and in the top bar.

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";

import type { Locale } from "@/i18n/request";
import { setLocaleCookie } from "@/lib/locale";

/**
 * Returns a function that saves the language in the NEXT_LOCALE cookie and
 * re-renders the server components (root layout included, so `<html lang>`
 * and the messages follow) without a full page load.
 */
export function useChangeLocale() {
  const router = useRouter();
  const current = useLocale();

  return function changeLocale(locale: Locale) {
    if (locale === current) {
      return;
    }
    setLocaleCookie(locale);
    router.refresh();
  };
}
