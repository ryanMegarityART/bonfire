"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Removing a row takes its button away, and the keyboard focus with it. Give `heading` as the ref
 * of the list's heading and call `removed` once a removal worked: the focus goes to the heading.
 */
export function useFocusAfterRemoval(): {
  heading: (element: HTMLElement | null) => void;
  removed: () => void;
} {
  const element = useRef<HTMLElement>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return {
    heading: useCallback((next) => {
      element.current = next;
    }, []),
    // After the confirm dialog has closed and tried to give the focus back to the button that is gone.
    removed: useCallback(() => {
      frame.current = requestAnimationFrame(() => {
        frame.current = requestAnimationFrame(() => element.current?.focus());
      });
    }, []),
  };
}
