"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { LanguageSwitch } from "@/components/layout/LanguageSwitch";
import { Owl } from "@/components/layout/Owl";
import { Button, ErrorNote } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { FINANCE_ROLES, type User } from "@/lib/session";

export default function Login() {
  const { t } = useLang();
  const router = useRouter();
  const client = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  // Sets the security cookie the sign-in request needs.
  useEffect(() => { api("auth/me").catch(setError); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ user: User }>("auth/login", { username: form.get("username"), password: form.get("password") });
      if (!FINANCE_ROLES.includes(data.user.role) || !data.user.school) {
        await api("auth/logout", {});
        throw new ApiError(403, { en: "This account cannot open Finance.", my: "ဒီအကောင့်ဖြင့် ဘဏ္ဍာရေးကို ဖွင့်၍မရပါ။" });
      }
      client.setQueryData(["me"], data);
      router.replace("/finance");
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex items-center gap-4 bg-brand px-7 py-6 text-on-brand">
          <Owl size={40} />
          <div><h1 className="text-2xl font-extrabold">ZeeQwat</h1><p>{t("School finance", "ကျောင်းဘဏ္ဍာရေး")}</p></div>
        </div>
        <form onSubmit={submit} className="space-y-4 p-7">
          <label className="block font-semibold">{t("User name", "အသုံးပြုသူအမည်")}<input name="username" required autoComplete="username" autoCapitalize="none" className="field mt-1 font-normal" /></label>
          <label className="block font-semibold">{t("Password", "စကားဝှက်")}<input name="password" type={show ? "text" : "password"} required autoComplete="current-password" className="field mt-1 font-normal" /></label>
          <label className="flex min-h-(--button-height) w-fit cursor-pointer items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--brand-primary)]" checked={show} onChange={(e) => setShow(e.target.checked)} />{t("Show the password", "စကားဝှက်ကို ပြပါ")}</label>
          <ErrorNote error={error} />
          <Button type="submit" busy={busy} className="w-full">{t("Sign in", "ဝင်ရန်")}</Button>
          <div className="flex justify-center pt-2"><LanguageSwitch /></div>
        </form>
      </div>
    </main>
  );
}
