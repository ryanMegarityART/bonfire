"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { pauseAsThePageHides } from "@/lib/api";

const PHONE = "(hover: none) and (pointer: coarse)";

/** Whether this is a phone or tablet: touch only, no mouse. False until known. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

/**
 * On a phone that plays the music, leaving the page stops it (iOS pauses embedded YouTube, and YouTube's
 * rules forbid playing in the background). So the party is paused as the page goes ("away", which linking
 * a TV meanwhile undoes), and guests see "Paused" rather than a song that seems to play; coming back
 * carries on, through `resume`, which must leave alone a pause the host chose meanwhile.
 */
export function usePauseWhileAway(
  code: string,
  active: boolean,
  playing: boolean,
  resume: () => void,
): void {
  const pausedByLeaving = useRef(false);
  const state = useRef({ playing, resume });
  useEffect(() => {
    state.current = { playing, resume };
  }, [playing, resume]);

  useEffect(() => {
    if (!active) return;
    const changed = () => {
      if (document.hidden) {
        if (!state.current.playing) return;
        pausedByLeaving.current = true;
        pauseAsThePageHides(code);
      } else if (pausedByLeaving.current) {
        pausedByLeaving.current = false;
        state.current.resume();
      }
    };
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, [code, active]);
}
