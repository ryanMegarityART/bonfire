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
 * Asks before something happens; the caller says when it is open. Only "confirm" runs `onConfirm`, which
 * returns an error message to show, or null when it worked; after an error (or a rejection) the dialog stays
 * open to try again. While it runs, Cancel, Esc and taps outside do nothing: closing would not undo it.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  confirmVariant = "danger",
  onConfirm,
}: {
  open: boolean;
  /** Called when it was cancelled, and after `onConfirm` worked. */
  onClose: () => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** "primary" for a step forward, "danger" for something hard to undo. */
  confirmVariant?: "primary" | "danger";
  onConfirm: () => Promise<string | null>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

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
    if (problem) setError(problem);
    else close();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) close();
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
          <Button variant={confirmVariant} pending={pending} onClick={confirm}>
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
