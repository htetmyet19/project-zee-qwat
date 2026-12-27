"use client";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

export type Lang = "my" | "en";
type Values = Record<string, string | number>;
/** A text in the `finance` part of messages/en.json and my.json: its key, or its key with the values to fill in. */
export type Text = string | readonly [key: string, values: Values];
/** A name that people typed in both languages, or a message that the server sent in both. */
export type Both = { en: string; my: string };
export type Ref = Both & { id: number; code?: string };

/** Burmese digits typed by the user become ordinary digits before they are used. */
export const latin = (value: string) => value.replace(/[၀-၉]/g, (d) => String(d.charCodeAt(0) - 0x1040));

/** Today in Myanmar, whatever the computer's own time zone is. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(new Date());

export function build(lang: Lang, t: (key: string, values?: Values) => string) {
  const digits = (value: string | number) =>
    lang === "my" ? String(value).replace(/\d/g, (d) => String.fromCharCode(0x1040 + Number(d))) : String(value);
  const n = (value: string | number) => digits(Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 }));
  const tx = (text: Text) => (typeof text === "string" ? t(text) : t(text[0], text[1]));
  const pick = (both?: Both | null) => (both ? both[lang] : "");
  return {
    lang,
    t,
    tx,
    pick,
    /** A message key, or a message that the server sent in both languages. */
    say: (text: Text | Both) => (typeof text === "object" && "en" in text ? pick(text) : tx(text as Text)),
    both: (en: string, my: string) => (lang === "my" ? my : en),
    /** Digits only, for codes and percentages. */
    digits,
    /** A number with thousand separators. */
    n,
    money: (value: string | number) => t("format.money", { amount: n(value) }),
    date: (iso?: string | null) => {
      if (!iso) return "";
      const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
      return t("format.date", { year: digits(year), month: t(`months.${month}`), day: digits(day) });
    },
    month: (iso: string, short = false) => {
      const [year, month] = iso.split("-").map(Number);
      const name = t(`months.${month}`);
      return short ? name : t("format.month", { year: digits(year), month: name });
    },
    time: (iso: string) =>
      digits(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yangon", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))),
  };
}

export function useLang() {
  const t = useTranslations("finance");
  const lang = useLocale() as Lang;
  return useMemo(() => build(lang, (key, values) => t(key, values)), [lang, t]);
}
