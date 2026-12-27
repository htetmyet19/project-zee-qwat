"use client";

// Shared search box that reports what was typed after a pause (300 ms by
// default), so a list isn't re-fetched on every keystroke. Enter, or leaving
// the box, applies the text at once. Leaving matters: a click on a link blurs
// the box first (on mousedown), so the report lands before the navigation
// instead of 300 ms later, when it could overwrite the new page's URL.
//
// `value` is only the starting text. To clear the box from outside (e.g. a
// "Clear filters" button), change its React `key` so it remounts.

import { Search } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface SearchBarProps {
  value: string;
  /** Called with the text once typing pauses for `delay` ms, on Enter, or when the box loses focus. */
  onChange: (value: string) => void;
  /** Accessible name (translated), e.g. "Search users". */
  label: string;
  placeholder?: string;
  delay?: number;
  className?: string;
}

export function SearchBar({ value, onChange, label, placeholder, delay = 300, className }: SearchBarProps) {
  const [text, setText] = useState(value);
  // The last value reported (or received), so the effect only reports changes.
  const reported = useRef(value);
  const onChangeRef = useRef(onChange);
  // The pending pause timer, so Enter and blur can cancel it.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (text === reported.current) {
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      reported.current = text;
      onChangeRef.current(text);
    }, delay);
    return () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [text, delay]);

  // Reports now; the pause timer would otherwise report the same text again.
  function reportNow() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (text !== reported.current) {
      reported.current = text;
      onChangeRef.current(text);
    }
  }

  function submitNow(event: FormEvent) {
    event.preventDefault();
    reportNow();
  }

  return (
    <form role="search" onSubmit={submitNow} className={cn("relative w-full", className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-(--space-3) size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={reportNow}
        aria-label={label}
        placeholder={placeholder}
        className="h-(--button-height) rounded-(--button-radius) pl-9"
      />
    </form>
  );
}
