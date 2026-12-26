"use client";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "my" | "en";
/** Every visible text is written once, in both languages: [English, Burmese]. */
export type Text = readonly [en: string, my: string];
export type Ref = { id: number; en: string; my: string; code?: string };
export type Both = { en: string; my: string };

const MONTHS_MY = ["ဇန်နဝါရီ", "ဖေဖော်ဝါရီ", "မတ်", "ဧပြီ", "မေ", "ဇွန်", "ဇူလိုင်", "ဩဂုတ်", "စက်တင်ဘာ", "အောက်တိုဘာ", "နိုဝင်ဘာ", "ဒီဇင်ဘာ"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Burmese digits typed by the user become ordinary digits before they are used. */
export const latin = (value: string) => value.replace(/[၀-၉]/g, (d) => String(d.charCodeAt(0) - 0x1040));

/** Today in Myanmar, whatever the computer's own time zone is. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(new Date());

function build(lang: Lang) {
  const my = lang === "my";
  const digits = (value: string | number) =>
    my ? String(value).replace(/\d/g, (d) => String.fromCharCode(0x1040 + Number(d))) : String(value);
  const plain = (value: string | number) => digits(Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 }));
  return {
    lang,
    t: (en: string, burmese: string) => (my ? burmese : en),
    tx: (text: Text) => text[my ? 1 : 0],
    pick: (both?: Both | null) => (both ? both[lang] : ""),
    /** Digits only, for codes and percentages. */
    digits,
    /** A number with thousand separators. */
    n: plain,
    money: (value: string | number) => (my ? `${plain(value)} ကျပ်` : `${plain(value)} Ks`),
    date: (iso?: string | null) => {
      if (!iso) return "";
      const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
      return my ? `${digits(y)} ${MONTHS_MY[m - 1]} ${digits(d)}` : `${d} ${MONTHS_EN[m - 1]} ${y}`;
    },
    month: (iso: string, short = false) => {
      const [y, m] = iso.split("-").map(Number);
      const name = my ? MONTHS_MY[m - 1] : MONTHS_EN[m - 1];
      return short ? name : my ? `${digits(y)} ${name}` : `${name} ${y}`;
    },
    time: (iso: string) =>
      digits(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yangon", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))),
  };
}

type Value = ReturnType<typeof build> & { setLang: (lang: Lang) => void };
const Context = createContext<Value | null>(null);

export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initial);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.cookie = `zq-lang=${lang}; path=/; max-age=31536000; samesite=lax`;
  }, [lang]);
  const value = useMemo(() => ({ ...build(lang), setLang }), [lang]);
  return <Context value={value}>{children}</Context>;
}

export function useLang() {
  const value = useContext(Context);
  if (!value) throw new Error("useLang needs LanguageProvider");
  return value;
}
