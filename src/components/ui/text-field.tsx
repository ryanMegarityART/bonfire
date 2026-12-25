import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** A labelled text input, large enough to type on a phone in the dark. */
export function TextField({
  label,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-bold text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        className={cn(
          "min-h-14 rounded-xl border border-border bg-surface px-4 text-lg text-foreground placeholder:text-muted-foreground focus-visible:border-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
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
