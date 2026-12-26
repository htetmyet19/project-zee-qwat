// For tests only: renders a page's result in either language, with the real
// messages. next-intl/server works only inside Next.js, so tests replace it:
//   vi.mock("next-intl/server", async () => (await import("…/test-intl")).intlServer);

import { type AbstractIntlMessages, createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import en from "@/messages/en.json";
import my from "@/messages/my.json";

export type Language = "en" | "my";
const MESSAGES: Record<Language, AbstractIntlMessages> = { en, my };

let language: Language = "en";

/** A missing key fails the test instead of showing its name on the page. */
function onError(error: Error): never {
  throw error;
}

export const translator = (locale: Language) =>
  createTranslator({ locale, messages: MESSAGES[locale], namespace: "parents", onError });

export const intlServer = {
  getLocale: async () => language,
  getTranslations: async () => translator(language),
};

export async function renderIn(locale: Language, page: () => ReactNode | Promise<ReactNode>) {
  language = locale;
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} onError={onError}>
      {await page()}
    </NextIntlClientProvider>,
  );
  return host;
}
