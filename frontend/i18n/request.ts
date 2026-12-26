import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

// No locale in the URL: the locale comes from the NEXT_LOCALE cookie.
// Add "my" here once messages/my.json exists.
export const SUPPORTED_LOCALES = ["en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

function isSupportedLocale(value: string | undefined): value is Locale {
  return SUPPORTED_LOCALES.some((locale) => locale === value);
}

export default getRequestConfig(async () => {
  const requested = (await cookies()).get("NEXT_LOCALE")?.value;
  const locale = isSupportedLocale(requested) ? requested : DEFAULT_LOCALE;

  return {
    locale,
    // Same as Django's TIME_ZONE; without one next-intl warns about
    // server/browser markup mismatches when formatting dates.
    timeZone: "Asia/Yangon",
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
