"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query matches, following the screen as it changes. `serverValue` until the browser knows. */
export function useMedia(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    useCallback(
      (changed: () => void) => {
        const list = window.matchMedia(query);
        list.addEventListener("change", changed);
        return () => list.removeEventListener("change", changed);
      },
      [query],
    ),
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}
