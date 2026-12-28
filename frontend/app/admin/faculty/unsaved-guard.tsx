"use client";

// The Faculty page's unsaved-changes guard (R15). The Day view reports staged
// marks with setDirty; anything that would drop them (the tab switch, the
// Day/Month switch, the date change) goes through confirmLeave, which asks
// "Discard unsaved changes?" first. While dirty, an in-app link click (the
// sidebar, a breadcrumb) asks too, and beforeunload covers reloads and
// leaving the site.

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";

export interface UnsavedGuard {
  /** The Day view's staged changes: true while any aren't saved. */
  setDirty(dirty: boolean): void;
  /** Runs `proceed` at once when nothing is staged; otherwise asks first and runs it only on "Discard changes". */
  confirmLeave(proceed: () => void): void;
}

const UnsavedGuardContext = createContext<UnsavedGuard | null>(null);

/** The same-origin path an ordinary click on `anchor` would open, or null when the browser should handle it. */
function inAppTarget(event: MouseEvent, anchor: HTMLAnchorElement): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null; // opens a new tab or window: nothing is lost
  }
  if (anchor.target === "_blank" || anchor.hasAttribute("download")) {
    return null;
  }
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) {
    return null; // leaves the site: beforeunload asks
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("admin.staff.unsaved");
  const router = useRouter();
  const [dirty, setDirtyState] = useState(false);
  const [asking, setAsking] = useState(false);
  // Refs, so confirmLeave stays stable and reads the latest state.
  const dirtyRef = useRef(false);
  const pendingRef = useRef<(() => void) | null>(null);

  const setDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirtyState(next);
  }, []);

  const confirmLeave = useCallback((proceed: () => void) => {
    if (!dirtyRef.current) {
      proceed();
      return;
    }
    pendingRef.current = proceed;
    setAsking(true);
  }, []);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) {
        return;
      }
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }
      const target = inAppTarget(event, anchor);
      if (target === null) {
        return;
      }
      // Capture phase, so this runs before next/link's own handler, which then sees defaultPrevented and stays put.
      event.preventDefault();
      confirmLeave(() => router.push(target));
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty, confirmLeave, router]);

  function stay() {
    pendingRef.current = null;
    setAsking(false);
  }

  function discard() {
    const proceed = pendingRef.current;
    pendingRef.current = null;
    setAsking(false);
    setDirty(false);
    proceed?.();
  }

  const value = useMemo(() => ({ setDirty, confirmLeave }), [setDirty, confirmLeave]);

  return (
    <UnsavedGuardContext.Provider value={value}>
      {children}
      <Modal
        open={asking}
        onOpenChange={(open) => {
          if (!open) stay();
        }}
        title={t("title")}
        description={t("description")}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={stay} className="px-(--space-4)">
              {t("stay")}
            </Button>
            <Button variant="destructive" onClick={discard} className="px-(--space-4)">
              {t("discard")}
            </Button>
          </>
        }
      >
        {null}
      </Modal>
    </UnsavedGuardContext.Provider>
  );
}

/** The page's guard. Use it inside `UnsavedGuardProvider` (the Faculty page shell). */
export function useUnsavedGuard(): UnsavedGuard {
  const guard = useContext(UnsavedGuardContext);
  if (!guard) {
    throw new Error("useUnsavedGuard must be used inside UnsavedGuardProvider");
  }
  return guard;
}
