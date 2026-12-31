import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * What stands in the player's place while there is no player here: before the music starts, or while it
 * plays elsewhere. As tall as its words on a phone; the player's own shape on a laptop or TV.
 */
export function StagePanel({
  className,
  ...props
}: {
  className?: string;
  children: ReactNode;
  "aria-labelledby"?: string;
}) {
  return (
    <section
      className={cn(
        "grid w-full content-center justify-items-center gap-3 rounded-xl border border-border bg-surface p-4 text-center lg:aspect-video lg:min-h-72 lg:gap-4 lg:p-6",
        className,
      )}
      {...props}
    />
  );
}

/** The one button on the panel: larger on a TV-sized screen, where it is read across the room. */
export const STAGE_BUTTON = "2xl:min-h-20 2xl:px-10 2xl:text-3xl";
