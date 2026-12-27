"use client";

// Avatar button with the signed-in user's details, the language choice and
// Log out. Choosing a language switches the whole UI at once.

import { ChevronDown, LogOut } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useChangeLocale } from "@/hooks/use-change-locale";
import { useLogout } from "@/hooks/use-logout";
import { initials } from "@/lib/initials";
import { LANGUAGES } from "@/lib/locale";
import { useMe } from "@/services/auth";

export function ProfileMenu() {
  const t = useTranslations();
  const locale = useLocale();
  const changeLocale = useChangeLocale();
  const languageLabelId = useId();
  const { data: me } = useMe();
  const { logout, loggingOut, failed } = useLogout();

  return (
    <>
      {failed && (
        <p role="alert" className="rounded-(--button-radius) bg-(--error-bg) px-(--space-3) py-(--space-1) text-(--error)">
          {t("logout.failed")}
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            aria-label={
              me ? t("layout.profile.triggerFor", { name: me.full_name }) : t("layout.profile.trigger")
            }
            className="rounded-(--button-radius) px-(--space-1) md:px-(--space-2)"
          >
            <Avatar>
              <AvatarFallback className="bg-(--active-bg) font-medium text-(--active-text)">
                {initials(me?.full_name ?? "")}
              </AvatarFallback>
            </Avatar>
            {me && <span className="hidden max-w-40 truncate md:inline">{me.full_name}</span>}
            <ChevronDown aria-hidden className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 p-(--space-1)">
          {me && (
            <>
              <DropdownMenuLabel className="flex flex-col gap-(--space-1) px-(--space-2) py-(--space-2) text-(length:--font-size-body) font-normal">
                <span className="truncate font-semibold text-foreground">{me.full_name}</span>
                <span className="truncate text-muted-foreground">{me.email}</span>
                <span className="text-muted-foreground">{t(`roles.${me.role}`)}</span>
                {me.school && <span className="truncate text-muted-foreground">{me.school.name}</span>}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuLabel id={languageLabelId} className="px-(--space-2)">
            {t("language.label")}
          </DropdownMenuLabel>
          {/* Named by the visible label above, so screen readers say "Language" once. */}
          <DropdownMenuRadioGroup
            value={locale}
            onValueChange={(value) => {
              const choice = LANGUAGES.find((language) => language.locale === value);
              if (choice) {
                changeLocale(choice.locale);
              }
            }}
            aria-labelledby={languageLabelId}
          >
            {LANGUAGES.map(({ locale: value, label }) => (
              <DropdownMenuRadioItem key={value} value={value} lang={value} className="px-(--space-2) py-(--space-2)">
                {t(`language.${label}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={logout} disabled={loggingOut} className="px-(--space-2) py-(--space-2)">
            <LogOut aria-hidden />
            {loggingOut ? t("logout.inProgress") : t("logout.action")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
