"use client";

import { Bell } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { TeacherContext } from "@/app/faculty/_lib/types";

/** Opens the teacher's notifications and shows how many are new. */
export function FacultyBell() {
  const { t, number } = useFacultyFormat();
  const unread = useFacultyQuery<TeacherContext>("context/").data?.unread ?? 0;
  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className="relative size-11 rounded-(--button-radius) md:size-(--button-height)"
    >
      <Link
        href="/faculty/announcements?tab=history"
        aria-label={unread > 0 ? t("home.bellNew", { count: number(unread) }) : t("home.bell")}
      >
        <Bell aria-hidden className="size-5" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-0 right-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-(--error) px-1 text-xs leading-none font-semibold text-(--on-primary)"
          >
            {number(unread)}
          </span>
        )}
      </Link>
    </Button>
  );
}
