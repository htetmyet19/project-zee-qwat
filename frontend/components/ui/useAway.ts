"use client";
import { useEffect, useRef } from "react";

/** Closes a menu when the user presses Escape or somewhere else. Put the returned ref around the menu. */
export function useAway<T extends HTMLElement>(open: boolean, close: () => void) {
  const box = useRef<T>(null);
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) latest.current(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", away); };
  }, [open]);
  return box;
}
