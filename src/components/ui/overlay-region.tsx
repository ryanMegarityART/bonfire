"use client";

import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

const OverlayContainer = createContext<HTMLElement | null | undefined>(
  undefined,
);

/**
 * A part of the page that keeps its sheets and dialogs to itself: whatever opens inside it covers this
 * region and nothing else. The host's phone uses it for everything under the YouTube player, which
 * nothing may cover while it plays (YouTube's terms).
 */
export function OverlayRegion({
  className,
  children,
  ...props
}: ComponentProps<"div"> & { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  return (
    <OverlayContainer value={element}>
      <div
        ref={setElement}
        // The transform makes `position: fixed` inside mean "fixed to this region", not to the screen.
        className={cn("relative translate-z-0", className)}
        {...props}
      >
        {children}
      </div>
    </OverlayContainer>
  );
}

/**
 * Where a sheet or dialog is to be put: the region it was opened in, or undefined for the whole page. Null
 * while the region itself is not there yet.
 */
export const useOverlayContainer = () => useContext(OverlayContainer);
