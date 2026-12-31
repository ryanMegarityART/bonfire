"use client";

import { useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/text-field";

/**
 * A button that asks before it acts: tapping it opens an alert dialog with the consequence spelled
 * out, and only "confirm" runs `onConfirm`. Used for anything that is hard to undo (removing a
 * song, ending the party). `onConfirm` returns an error message to show, or null when it worked; after an
 * error (or a rejection) the dialog stays open to try again. While it runs, Cancel, Esc and taps outside do
 * nothing: closing would not undo it.
 */
export function ConfirmButton({
  children,
  title,
  description,
  confirmLabel,
  onConfirm,
  variant = "danger",
  size = "md",
  className,
  "aria-label": ariaLabel,
}: {
  /** The trigger's content. */
  children: ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<string | null>;
  variant?: "danger" | "outline" | "ghost";
  size?: "sm" | "md" | "lg" | "icon";
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    let problem: string | null;
    try {
      problem = await onConfirm();
    } catch (e) {
      console.error(`"${confirmLabel}" failed:`, e);
      problem = "That didn't work. Try again.";
    }
    setPending(false);
    setError(problem);
    if (!problem) setOpen(false);
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        aria-label={ariaLabel}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {children}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next);
        }}
      >
        <AlertDialogContent className="max-h-[calc(100%-var(--safe-bottom)-1rem)] overflow-y-auto border border-border p-5 ring-0">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-2xl font-bold">
              {title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-lg text-muted-foreground">
              {description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormError message={error} />
          <AlertDialogFooter className="-mx-5 -mb-5 flex-row justify-end border-border bg-surface px-5 py-3">
            <AlertDialogCancel variant="outline" size="md" disabled={pending}>
              Cancel
            </AlertDialogCancel>
            <Button variant="danger" pending={pending} onClick={confirm}>
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
