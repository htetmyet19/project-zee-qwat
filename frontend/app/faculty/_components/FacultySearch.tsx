"use client";

import { ChevronRight, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { FACULTY_TASKS, type SearchItem, searchItems } from "@/app/faculty/_lib/search";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { Assignment, ClassRef, StudentRef } from "@/app/faculty/_lib/types";

import { ErrorMessage, TextInput } from "./ui";

const SHOWN = 6;

/** The search box in the top bar. It opens a window that also lists everything a teacher can do. */
export function FacultySearch() {
  const { t } = useFacultyFormat();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="h-11 w-full min-w-0 justify-start gap-(--space-2) border-input bg-card px-(--space-3) font-normal text-muted-foreground md:h-(--button-height) lg:w-72"
        >
          <Search aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{t("search.open")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="top-0 flex h-svh max-w-none translate-y-0 flex-col gap-(--space-3) rounded-none p-(--space-4) sm:top-(--space-6) sm:h-auto sm:max-h-[85svh] sm:max-w-xl sm:rounded-(--card-radius)"
      >
        <SearchWindow close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SearchWindow({ close }: { close: () => void }) {
  const { t, name, className } = useFacultyFormat();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const classes = useFacultyQuery<(ClassRef & { students: StudentRef[] })[]>("students/");
  const assignments = useFacultyQuery<Assignment[]>("assignments/");

  const tasks = FACULTY_TASKS.map((task): SearchItem => {
    const label = t(`search.tasks.${task.key}`);
    return { id: task.key, label, href: task.href, words: [label, task.words] };
  });
  const classWords = (item: Pick<ClassRef, "grade" | "section">) => [
    className(item),
    `grade ${item.grade} ${item.section}`,
  ];
  const lists = {
    students: (classes.data ?? []).flatMap((item) =>
      item.students.map((student): SearchItem => ({
        id: student.id,
        label: name(student.name),
        detail: className(item),
        href: `/faculty/progress?student=${student.id}`,
        words: [student.name.en, student.name.my, student.code, ...classWords(item)],
      })),
    ),
    classes: (classes.data ?? []).map((item): SearchItem => ({
      id: item.id,
      label: className(item),
      detail: t("home.takeAttendance"),
      href: `/faculty/attendance?class=${item.id}`,
      words: classWords(item),
    })),
    homework: (assignments.data ?? []).map((item): SearchItem => ({
      id: item.id,
      label: item.title,
      detail: className(item.class),
      href: `/faculty/assignments/${item.id}`,
      words: [item.title, item.subject.name.en, item.subject.name.my, ...classWords(item.class)],
    })),
    tasks,
  };
  const typed = query.trim() !== "";
  const groups = (["classes", "students", "homework", "tasks"] as const)
    .map((key) => ({ key, items: typed ? searchItems(lists[key], query) : key === "tasks" ? tasks : [] }))
    .filter((group) => group.items.length > 0);
  const failed = classes.isError ? classes : assignments.isError ? assignments : null;
  const loading = classes.isPending || assignments.isPending;

  return (
    <>
      <DialogTitle className="sr-only">{t("search.title")}</DialogTitle>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const first = typed ? groups[0]?.items[0] : undefined;
          if (first) {
            close();
            router.push(first.href);
          }
        }}
        className="flex items-center gap-(--space-2)"
      >
        <TextInput
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={t("search.title")}
          placeholder={t("search.placeholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-12 md:h-12 md:text-base [&::-webkit-search-cancel-button]:hidden"
        />
        <DialogClose asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("actions.close")}
            className="size-11 shrink-0"
          >
            <X aria-hidden className="size-5" />
          </Button>
        </DialogClose>
      </form>
      <DialogDescription>{t("search.hint")}</DialogDescription>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        {typed && failed && <ErrorMessage error={failed.error} />}
        {typed && groups.length === 0 && !failed && (
          <p className="py-(--space-4) text-muted-foreground">{loading ? t("state.loading") : t("search.none")}</p>
        )}
        {groups.map(({ key, items }) => (
          <section key={key} className="mb-(--space-4)">
            <h3 className="mb-(--space-1) font-semibold text-muted-foreground">
              {typed ? t(`search.groups.${key}`) : t("search.what")}
            </h3>
            <ul>
              {(typed ? items.slice(0, SHOWN) : items).map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={close}
                    className="flex min-h-12 items-center justify-between gap-(--space-3) rounded-(--button-radius) px-(--space-3) py-(--space-1) text-base outline-none hover:bg-(--hover-bg) focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    <span className="min-w-0">
                      <span className="font-medium">{item.label}</span>
                      {item.detail && <span className="block text-sm text-muted-foreground">{item.detail}</span>}
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
            {typed && items.length > SHOWN && (
              <p className="px-(--space-3) text-sm text-muted-foreground">{t("search.more")}</p>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
