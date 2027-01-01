"use client";

import { Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { SongRow } from "@/components/room/song-row";
import { ConfirmButton } from "@/components/ui/confirm-button";
import type { ClientCommand, RoomView } from "@/server/service";
import { useFocusAfterRemoval } from "./use-focus-after-removal";

/** The waiting songs with their scores, each with a way to remove it. */
export function HostQueue({
  queue,
  scrolls,
  empty,
  send,
}: {
  queue: RoomView["queue"];
  /** Scrolls inside the height it is given, rather than growing the page. */
  scrolls: boolean;
  /** Shown when nothing waits. */
  empty: ReactNode;
  send: (command: ClientCommand) => Promise<string | null>;
}) {
  const { heading, removed } = useFocusAfterRemoval();
  return (
    <section
      aria-labelledby="queue-title"
      className={scrolls ? "flex min-h-28 flex-1 flex-col" : undefined}
    >
      <h2
        id="queue-title"
        ref={heading}
        tabIndex={-1}
        className="shrink-0 text-lg font-bold outline-none lg:text-xl 2xl:text-3xl"
      >
        Up next
      </h2>
      {queue.length ? (
        <ol
          // Focusable when it scrolls, so a keyboard can scroll it.
          tabIndex={scrolls ? 0 : undefined}
          aria-labelledby="queue-title"
          className={
            scrolls
              ? "min-h-0 flex-1 relative overflow-y-auto overscroll-contain rounded-md"
              : undefined
          }
        >
          {queue.map((item) => (
            <SongRow key={item.id} item={item}>
              <span className="min-w-6 text-center text-lg font-bold tabular-nums">
                <span className="sr-only">Score </span>
                {item.score}
              </span>
              <ConfirmButton
                variant="ghost"
                size="icon"
                aria-label={`Remove ${item.track.title}`}
                title="Remove this song?"
                description={`“${item.track.title}” leaves the queue, with its votes.`}
                confirmLabel="Remove"
                onConfirm={async () => {
                  const problem = await send({
                    type: "remove",
                    itemId: item.id,
                  });
                  if (!problem) removed();
                  return problem;
                }}
              >
                <Trash2Icon aria-hidden />
              </ConfirmButton>
            </SongRow>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground lg:mt-2 2xl:text-xl">{empty}</p>
      )}
    </section>
  );
}
