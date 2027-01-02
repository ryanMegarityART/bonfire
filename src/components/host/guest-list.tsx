"use client";

import { ChevronRightIcon, UserMinusIcon } from "lucide-react";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { REJOIN_WAIT_MS, type GuestSummary } from "@/core";
import { useFocusAfterRemoval } from "./use-focus-after-removal";

/** From this many guests nobody voted for, they can be removed together; fewer are as quick one by one. */
const REMOVE_TOGETHER_FROM = 2;

/** Who is in the party, with a way to remove someone, or everyone nobody voted for at once. */
export function GuestList({
  guests,
  folded,
  onRemove,
  onRemoveWithoutVotes,
}: {
  guests: GuestSummary[];
  /** Folded away until the host wants it, where it shares the page with everything else. */
  folded: boolean;
  /** Resolves to a message for the host, or null when it worked. */
  onRemove: (memberId: string) => Promise<string | null>;
  /** Removes every guest marked `withoutVotes`; resolves as `onRemove` does. */
  onRemoveWithoutVotes: () => Promise<string | null>;
}) {
  const { heading, removed } = useFocusAfterRemoval();
  const title = `Guests (${guests.length})`;
  const leaving = guests.filter((guest) => guest.withoutVotes);
  const withoutVotes = leaving.length;
  const songs = leaving.reduce((sum, { waiting }) => sum + waiting, 0);
  const songsToo =
    songs === 0
      ? ""
      : songs === 1
        ? "1 waiting song and "
        : `${songs} waiting songs and `;
  const removeWithoutVotes =
    withoutVotes >= REMOVE_TOGETHER_FROM ? (
      <ConfirmButton
        className="my-2"
        title={`Remove ${withoutVotes} guests nobody voted for?`}
        description={`They have no songs, or none that anyone else voted up. Their ${songsToo}votes go too. They can join again with the party code.`}
        confirmLabel="Remove"
        onConfirm={async () => {
          const problem = await onRemoveWithoutVotes();
          if (!problem) removed();
          return problem;
        }}
      >
        Remove {withoutVotes} guests nobody voted for
      </ConfirmButton>
    ) : null;
  const rows = (
    <ul aria-label="Guests">
      {guests.map(({ id, name, waiting }) => (
        <li
          key={id}
          className="flex items-center gap-3 border-b border-border py-1 last:border-b-0"
        >
          <p className="min-w-0 flex-1 break-words">
            <span className="font-semibold">{name}</span>
            {waiting ? (
              <span className="text-sm text-muted-foreground">
                {" "}
                {waiting === 1 ? "1 song waiting" : `${waiting} songs waiting`}
              </span>
            ) : null}
          </p>
          <ConfirmButton
            variant="ghost"
            size="icon"
            aria-label={`Remove ${name} from the party`}
            title={`Remove ${name}?`}
            description={`Their waiting songs and votes go too. On the same phone, they can join again after ${REJOIN_WAIT_MS / 60_000} minutes.`}
            confirmLabel="Remove"
            onConfirm={async () => {
              const problem = await onRemove(id);
              if (!problem) removed();
              return problem;
            }}
          >
            <UserMinusIcon aria-hidden />
          </ConfirmButton>
        </li>
      ))}
    </ul>
  );

  if (!folded)
    return (
      <section>
        <h3
          ref={heading}
          tabIndex={-1}
          className="font-semibold text-muted-foreground outline-none"
        >
          {guests.length ? title : "No guests yet"}
        </h3>
        {removeWithoutVotes}
        {rows}
      </section>
    );
  if (guests.length === 0) return null;
  return (
    <details className="group">
      <summary
        ref={heading}
        className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-lg font-semibold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden"
      >
        <ChevronRightIcon
          aria-hidden
          className="size-5 transition-transform group-open:rotate-90"
        />
        {title}
      </summary>
      {removeWithoutVotes}
      {rows}
    </details>
  );
}
