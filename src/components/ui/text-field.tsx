import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * A labelled text input, large enough to type on a phone in the dark. `hideLabel` keeps the label for screen
 * readers only, for a single box whose placeholder and button say the same.
 */
export function TextField({
  label,
  hideLabel = false,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 flex-1 gap-1.5">
      <label
        htmlFor={id}
        className={
          hideLabel ? "sr-only" : "text-sm font-bold text-muted-foreground"
        }
      >
        {label}
      </label>
      <input
        id={id}
        className={cn(
          "min-h-14 w-full min-w-0 rounded-xl border border-border bg-surface px-4 text-lg text-foreground placeholder:text-muted-foreground focus-visible:border-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          className,
        )}
        {...props}
      />
    </div>
  );
}

/** A form error, announced to screen readers. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-base text-danger">
      {message}
    </p>
  );
}
