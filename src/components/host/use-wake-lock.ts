"use client";

import { useEffect } from "react";

/**
 * Keeps the screen on while `active` (the host screen while music plays), using the
 * Screen Wake Lock API where the browser has it. The browser drops the lock whenever the page is
 * hidden, so it is asked for again each time the page comes back. Without the API nothing happens:
 * the room catches up by itself when the screen wakes (see useRoom).
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === "undefined") return;
    // Typed as always there, but older browsers lack it.
    if (!("wakeLock" in navigator)) return;
    const wakeLock = navigator.wakeLock;
    let sentinel: WakeLockSentinel | null = null;
    let stopped = false;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      wakeLock
        .request("screen")
        .then((lock) => {
          if (stopped) void lock.release();
          else sentinel = lock;
        })
        // Refused (battery saver, no permission): the screen may sleep, and the room still recovers.
        .catch(() => {});
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", request);
      void sentinel?.release().catch(() => {});
    };
  }, [active]);
}
