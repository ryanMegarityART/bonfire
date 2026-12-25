"use client";

import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { useState } from "react";
import type { QueueItemView, Vote } from "@/core";
import { cn } from "@/lib/utils";

/** Up and down votes around the score. Tapping your own vote again takes it back. */
export function VoteButtons({
  item,
  onVote,
}: {
  item: Pick<QueueItemView, "track" | "score" | "yourVote">;
  onVote: (vote: Vote | 0) => Promise<unknown>;
}) {
  // Shown at once; the server's answer replaces it.
  const [tapped, setTapped] = useState<Vote | 0 | null>(null);
  const yours = tapped ?? item.yourVote;
  const score = item.score - item.yourVote + yours;

  async function vote(value: Vote) {
    const next = yours === value ? 0 : value;
    setTapped(next);
    await onVote(next);
    setTapped(null);
  }

  const button = (value: Vote) => {
    const chosen = yours === value;
    const Icon = value === 1 ? ThumbsUpIcon : ThumbsDownIcon;
    return (
      <button
        type="button"
        aria-pressed={chosen}
        aria-label={`Vote ${item.track.title} ${value === 1 ? "up" : "down"}`}
        disabled={tapped !== null}
        onClick={() => vote(value)}
        className={cn(
          "grid size-11 place-items-center rounded-lg border transition-colors",
          chosen
            ? "border-secondary bg-secondary text-background"
            : "border-border bg-surface text-foreground hover:bg-surface-raised",
        )}
      >
        <Icon className="size-5" aria-hidden />
      </button>
    );
  };

  return (
    <div className="flex shrink-0 items-center">
      {button(1)}
      <span className="min-w-7 text-center font-bold tabular-nums">
        <span className="sr-only">Score </span>
        {score}
      </span>
      {button(-1)}
    </div>
  );
}
