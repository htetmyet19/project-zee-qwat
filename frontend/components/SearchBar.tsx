"use client";

// Shared search box that reports what was typed after a pause (300 ms by
// default), so a list isn't re-fetched on every keystroke. Enter applies the
// text at once.
//
// `value` is only the starting text. To clear the box from outside (e.g. a
// "Clear filters" button), change its React `key` so it remounts.

import { Search } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface SearchBarProps {
  value: string;
  /** Called with the text once typing pauses for `delay` ms, or on Enter. */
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

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (text === reported.current) {
      return;
    }
    const timer = setTimeout(() => {
      reported.current = text;
      onChangeRef.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  function submitNow(event: FormEvent) {
    event.preventDefault();
    if (text !== reported.current) {
      reported.current = text;
      onChangeRef.current(text);
    }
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
        aria-label={label}
        placeholder={placeholder}
        className="h-(--button-height) rounded-(--button-radius) pl-9"
      />
    </form>
  );
}
