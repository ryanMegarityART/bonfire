"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * A button that asks before it acts, with the consequence spelled out in a ConfirmDialog. Used for anything
 * that is hard to undo (removing a song, ending the party).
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
  /** Resolves to an error message to show, or null when it worked. */
  onConfirm: () => Promise<string | null>;
  variant?: "danger" | "outline" | "ghost";
  size?: "sm" | "md" | "lg" | "icon";
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        aria-label={ariaLabel}
        onClick={() => setOpen(true)}
      >
        {children}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        onConfirm={onConfirm}
      />
    </>
  );
}
