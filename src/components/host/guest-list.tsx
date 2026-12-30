"use client";

import { ChevronRightIcon, UserMinusIcon } from "lucide-react";
import { ConfirmButton } from "@/components/ui/confirm-button";
import type { GuestSummary } from "@/core";

/** Who is in the party, folded away until the host wants it, with a way to remove someone. */
export function GuestList({
  guests,
  onRemove,
}: {
  guests: GuestSummary[];
  /** Resolves to a message for the host, or null when it worked. */
  onRemove: (memberId: string) => Promise<string | null>;
}) {
  if (guests.length === 0) return null;
  return (
    <details className="group">
      <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-lg text-lg font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-5 transition-transform group-open:rotate-90"
        />
        Guests ({guests.length})
      </summary>
      <ul aria-label="Guests" className="mt-1">
        {guests.map(({ id, name, waiting }) => (
          <li
            key={id}
            className="flex items-center gap-3 border-b border-border py-2 last:border-b-0"
          >
            <p className="min-w-0 flex-1 break-words">
              <span className="font-semibold">{name}</span>
              {waiting ? (
                <span className="text-sm text-muted-foreground">
                  {" "}
                  {waiting === 1
                    ? "1 song waiting"
                    : `${waiting} songs waiting`}
                </span>
              ) : null}
            </p>
            <ConfirmButton
              variant="ghost"
              size="icon"
              aria-label={`Remove ${name} from the party`}
              title={`Remove ${name}?`}
              description="Their waiting songs and votes go too. They can join again with the party code."
              confirmLabel="Remove"
              onConfirm={() => onRemove(id)}
            >
              <UserMinusIcon aria-hidden />
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </details>
  );
}
