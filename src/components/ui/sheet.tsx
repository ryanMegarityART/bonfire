"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useOverlayContainer } from "@/components/ui/overlay-region";

/**
 * shadcn's sheet, cut down to the one kind used here: it fills the OverlayRegion it is opened in. It holds
 * the keyboard focus, gives it back, and closes on Esc, but leaves the page outside the region alone
 * ("trap-focus"), so the player above it can still be used and a small screen can still scroll.
 */
function Sheet(props: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root modal="trap-focus" {...props} />;
}

/** The sheet itself: its title and Close on one row, then `children`, which scroll, then `footer`, which does not. */
function SheetContent({
  title,
  className,
  children,
  footer,
  ...props
}: Omit<SheetPrimitive.Popup.Props, "title"> & {
  title: string;
  footer?: ReactNode;
}) {
  return (
    <SheetPrimitive.Portal container={useOverlayContainer()}>
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          "fixed inset-0 z-50 flex flex-col rounded-t-2xl border-t border-border bg-surface pb-(--safe-bottom) text-foreground transition duration-200 ease-out outline-none data-ending-style:translate-y-4 data-ending-style:opacity-0 data-starting-style:translate-y-4 data-starting-style:opacity-0",
          className,
        )}
        {...props}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 pt-1">
          <SheetPrimitive.Title className="text-xl font-bold">
            {title}
          </SheetPrimitive.Title>
          <SheetPrimitive.Close
            render={
              <Button
                variant="ghost"
                size="icon"
                // Its icon lines up with the edge, except on its side, where the notch may be there.
                className="-mr-3 landscape:mr-0"
                aria-label="Close"
              />
            }
          >
            <XIcon aria-hidden />
          </SheetPrimitive.Close>
        </div>
        {/* The negative margin leaves room for focus rings, which scrolling would cut off. */}
        <div className="-mx-1 min-h-0 flex-1 relative overflow-y-auto overscroll-contain px-1 pt-1 pb-3">
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-border py-3">{footer}</div>
        ) : null}
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetContent };
